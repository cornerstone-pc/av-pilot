import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { createMuteGroupKeys, type MuteGroupFailure } from "../../src/actions/mute-group-keys";
import { createX32Clients } from "../../src/actions/x32-clients";
import { createX32Client } from "../../src/devices/x32";
import { openSilentUdpServer, openUdpClient } from "../fakes/clients";
import { recordMuteKey } from "../fakes/mute-key";
import { withProfiles } from "../fakes/x32-keys";
import { startX32Server } from "../fakes/x32-server";

type Server = Awaited<ReturnType<typeof startX32Server>>;

const host = "127.0.0.1";
const muteGroup = "/config/mute/2";
const activatePacket = Buffer.from("/config/mute/2\0\0,i\0\0\0\0\0\x01");
const deactivatePacket = Buffer.from("/config/mute/2\0\0,i\0\0\0\0\0\0");
const queryPacket = Buffer.from("/config/mute/2\0\0");
const mute = { device: "X32", group: 2, mode: "mute" } as const;
const unmute = { ...mute, mode: "unmute" } as const;
const toggle = { ...mute, mode: "toggle" } as const;

describe("createMuteGroupKeys", () => {
  let server: Server;
  let keys: ReturnType<typeof createKeys>;
  let clients: ReturnType<typeof createX32Client>[];
  let failures: MuteGroupFailure[];
  let silentServers: Awaited<ReturnType<typeof openSilentUdpServer>>[];

  function createKeys() {
    const x32Clients = createX32Clients((options) => {
      const client = createX32Client({ ...options, queryTimeoutMs: 150 });
      clients.push(client);
      return client;
    });
    return withProfiles(
      x32Clients,
      createMuteGroupKeys(x32Clients, (failure) => failures.push(failure)),
    );
  }

  function profile({ port }: { port: number }, name = "X32") {
    return { kind: "x32", name, host, port } as const;
  }

  function writes({ packets }: Server = server): Buffer[] {
    return packets().flatMap(({ raw, decoded }) =>
      decoded.kind === "message" && decoded.args.length > 0 ? [raw] : [],
    );
  }

  async function changeOnConsole(packet: Buffer): Promise<void> {
    const other = await openUdpClient(server.port);
    other.send(packet);
    other.send(queryPacket);
    await other.receive();
    await other.close();
  }

  beforeEach(async () => {
    clients = [];
    failures = [];
    silentServers = [];
    server = await startX32Server();
    keys = createKeys();
    await keys.setProfiles([profile(server)]);
  });

  afterEach(async () => {
    await Promise.all(clients.map((client) => client.close()));
    await server.stop();
    await Promise.all(silentServers.map((silent) => silent.close()));
  });

  it("shows the state of the console when a key appears", async () => {
    await changeOnConsole(activatePacket);
    const key = recordMuteKey();
    await keys.show("key", key.port, mute);

    expect(key.state()).toBe(1);
    expect(key.alerts()).toBe(0);
  });

  it("sends int 1 on each mute press", async () => {
    const key = recordMuteKey();
    await keys.show("key", key.port, mute);
    await keys.press(key.port, mute);

    expect(writes()).toEqual([activatePacket]);
    expect(key.state()).toBe(1);

    await keys.press(key.port, mute);

    expect(writes()).toEqual([activatePacket, activatePacket]);
    expect(key.state()).toBe(1);
    expect(key.alerts()).toBe(0);
  });

  it("sends int 0 on an unmute press", async () => {
    await changeOnConsole(activatePacket);
    const key = recordMuteKey();
    await keys.show("key", key.port, unmute);
    await keys.press(key.port, unmute);

    expect(writes()).toEqual([activatePacket, deactivatePacket]);
    expect(key.state()).toBe(0);
  });

  it.each([
    ["live", deactivatePacket, activatePacket, 1],
    ["muted", activatePacket, deactivatePacket, 0],
  ] as const)("toggles a group that is %s", async (_case, held, sent, state) => {
    await changeOnConsole(held);
    const key = recordMuteKey();
    await keys.show("key", key.port, toggle);
    await keys.press(key.port, toggle);

    expect(writes()).toEqual([held, sent]);
    expect(key.state()).toBe(state);
  });

  it.each([
    [mute, deactivatePacket, activatePacket],
    [unmute, activatePacket, deactivatePacket],
    [toggle, deactivatePacket, activatePacket],
    [toggle, activatePacket, deactivatePacket],
  ])("sends the packet of a key that never appeared: %j", async (settings, held, sent) => {
    await changeOnConsole(held);
    const key = recordMuteKey();
    await keys.press(key.port, settings);

    expect(writes()).toEqual([held, sent]);
    expect(key.alerts()).toBe(0);
  });

  it("uses the settings of the press, not the shown settings", async () => {
    const key = recordMuteKey();
    await keys.show("key", key.port, { ...unmute, group: 3 });
    await keys.press(key.port, mute);

    expect(writes()).toEqual([activatePacket]);
  });

  it("flips each key of the group when the console changes", async () => {
    const muteKey = recordMuteKey();
    const unmuteKey = recordMuteKey();
    const otherGroupKey = recordMuteKey();
    await keys.show("mute", muteKey.port, mute);
    await keys.show("unmute", unmuteKey.port, unmute);
    await keys.show("other", otherGroupKey.port, { ...mute, group: 3 });
    await server.waitForPackets("/xremote", 1);

    await changeOnConsole(activatePacket);
    await Promise.all([muteKey.waitForState(1), unmuteKey.waitForState(1)]);
    expect(otherGroupKey.state()).toBe(0);

    await changeOnConsole(deactivatePacket);
    await Promise.all([muteKey.waitForState(0), unmuteKey.waitForState(0)]);
  });

  it("does not change a hidden key", async () => {
    const hidden = recordMuteKey();
    const visible = recordMuteKey();
    await keys.show("hidden", hidden.port, mute);
    await keys.show("visible", visible.port, mute);
    keys.hide("hidden");
    await keys.press(visible.port, mute);

    expect(visible.state()).toBe(1);
    expect(hidden.state()).toBe(0);
    expect(writes()).toEqual([activatePacket]);
  });

  it("shows the alert when the console does not answer", async () => {
    const silent = await openSilentUdpServer();
    silentServers.push(silent);
    await keys.setProfiles([profile(silent)]);
    const key = recordMuteKey();
    await keys.show("key", key.port, mute);
    await keys.press(key.port, mute);

    expect(key.alerts()).toBe(2);
    expect(key.state()).toBeUndefined();
    expect(failures).toEqual([
      { error: { kind: "timeout" }, settings: mute },
      { error: { kind: "timeout" }, settings: mute },
    ]);
  });

  it.each<[string, object, MuteGroupFailure["error"]["kind"]]>([
    ["no device", { ...mute, device: "" }, "invalid-settings"],
    ["no settings", {}, "invalid-settings"],
    ["a device with no profile", { ...mute, device: "Spare X32" }, "unknown-device"],
  ])("shows the alert on a press with %s", async (_case, settings, kind) => {
    await keys.setProfiles([profile(server), profile(server, "Monitor X32")]);
    const key = recordMuteKey();
    await keys.show("key", key.port, settings);
    const alerts = key.alerts();
    await keys.press(key.port, settings);

    expect(key.alerts()).toBe(alerts + 1);
    expect(failures.at(-1)?.error.kind).toBe(kind);
    expect(writes()).toEqual([]);
  });

  it("waits for the device profiles before it reads the console", async () => {
    const key = recordMuteKey();
    const starting = createKeys();
    await starting.show("key", key.port, mute);

    expect(key.state()).toBeUndefined();
    expect(key.alerts()).toBe(0);

    await starting.setProfiles([profile(server)]);

    expect(key.state()).toBe(0);
  });

  it("replaces only the clients of changed profiles", async () => {
    const second = await startX32Server();
    const kept = profile(server, "Kept");
    await keys.setProfiles([kept, profile(server)]);
    const [changedClient, keptClient] = clients;

    await keys.setProfiles([kept, profile(second)]);
    const key = recordMuteKey();
    await keys.show("key", key.port, mute);
    await keys.press(key.port, mute);

    expect(clients).toHaveLength(3);
    expect((await keptClient?.query(muteGroup))?.ok).toBe(true);
    expect(await changedClient?.query(muteGroup)).toEqual({ ok: false, error: { kind: "closed" } });
    expect(writes(second)).toEqual([activatePacket]);
    await second.stop();
  });
});
