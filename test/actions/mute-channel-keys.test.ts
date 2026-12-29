import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import {
  createMuteChannelKeys,
  type MuteChannelFailure,
} from "../../src/actions/mute-channel-keys";
import { createX32Clients } from "../../src/actions/x32-clients";
import { createX32Client } from "../../src/devices/x32";
import { openSilentUdpServer, openUdpClient } from "../fakes/clients";
import { recordMuteKey } from "../fakes/mute-key";
import { withProfiles } from "../fakes/x32-keys";
import { startX32Server } from "../fakes/x32-server";

const auxIn = "/auxin/05/mix/on";
const queryPacket = Buffer.from("/auxin/05/mix/on\0\0\0\0");
const mutePacket = Buffer.from("/auxin/05/mix/on\0\0\0\0,i\0\0\0\0\0\0");
const unmutePacket = Buffer.from("/auxin/05/mix/on\0\0\0\0,i\0\0\0\0\0\x01");
const mute = { device: "X32", strip: "/auxin/05", mode: "mute" } as const;
const unmute = { ...mute, mode: "unmute" } as const;
const toggle = { ...mute, mode: "toggle" } as const;

function profile(port: number) {
  return { kind: "x32", name: "X32", host: "127.0.0.1", port } as const;
}

describe("createMuteChannelKeys", () => {
  let server: Awaited<ReturnType<typeof startX32Server>>;
  let keys: ReturnType<typeof createKeys>;
  let clients: ReturnType<typeof createX32Client>[];
  let failures: MuteChannelFailure[];

  function createKeys() {
    const x32Clients = createX32Clients((options) => {
      const client = createX32Client({ ...options, queryTimeoutMs: 150 });
      clients.push(client);
      return client;
    });
    return withProfiles(
      x32Clients,
      createMuteChannelKeys(x32Clients, (failure) => failures.push(failure)),
    );
  }

  function writes(): Buffer[] {
    return server
      .packets()
      .flatMap(({ raw, decoded }) =>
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
    server = await startX32Server();
    keys = createKeys();
    await keys.setProfiles([profile(server.port)]);
  });

  afterEach(async () => {
    await Promise.all(clients.map((client) => client.close()));
    await server.stop();
  });

  it.each([
    ["live", unmutePacket, 0],
    ["muted", mutePacket, 1],
  ] as const)("shows a strip that is %s when a key appears", async (_case, held, state) => {
    await changeOnConsole(held);
    const key = recordMuteKey();
    await keys.show("key", key.port, mute);

    expect(key.state()).toBe(state);
    expect(key.alerts()).toBe(0);
  });

  it("sends int 0 on each mute press", async () => {
    const key = recordMuteKey();
    await keys.show("key", key.port, mute);
    await keys.press(key.port, mute);

    expect(writes()).toEqual([mutePacket]);
    expect(server.isMuted(auxIn)).toBe(true);
    expect(key.state()).toBe(1);

    await keys.press(key.port, mute);

    expect(writes()).toEqual([mutePacket, mutePacket]);
    expect(server.isMuted(auxIn)).toBe(true);
    expect(key.state()).toBe(1);
    expect(key.alerts()).toBe(0);
  });

  it("sends int 1 on an unmute press", async () => {
    await changeOnConsole(mutePacket);
    const key = recordMuteKey();
    await keys.show("key", key.port, unmute);
    await keys.press(key.port, unmute);

    expect(writes()).toEqual([mutePacket, unmutePacket]);
    expect(server.isMuted(auxIn)).toBe(false);
    expect(key.state()).toBe(0);
  });

  it.each([
    ["live", unmutePacket, mutePacket, 1],
    ["muted", mutePacket, unmutePacket, 0],
  ] as const)("toggles a strip that is %s", async (_case, held, sent, state) => {
    await changeOnConsole(held);
    const key = recordMuteKey();
    await keys.show("key", key.port, toggle);
    await keys.press(key.port, toggle);

    expect(writes()).toEqual([held, sent]);
    expect(server.isMuted(auxIn)).toBe(state === 1);
    expect(key.state()).toBe(state);
  });

  it("flips only the keys of the strip when a second client changes it", async () => {
    const key = recordMuteKey();
    const otherStripKey = recordMuteKey();
    await keys.show("key", key.port, mute);
    await keys.show("other", otherStripKey.port, { ...mute, strip: "/ch/05" });
    await server.waitForPackets("/xremote", 1);

    await changeOnConsole(mutePacket);
    await key.waitForState(1);
    expect(otherStripKey.state()).toBe(0);

    await changeOnConsole(unmutePacket);
    await key.waitForState(0);
  });

  it("shows the alert when the console does not answer", async () => {
    const silent = await openSilentUdpServer();
    await keys.setProfiles([profile(silent.port)]);
    const key = recordMuteKey();
    await keys.press(key.port, mute);
    await silent.close();

    expect(key.alerts()).toBe(1);
    expect(key.state()).toBeUndefined();
    expect(failures).toEqual([{ error: { kind: "timeout" }, settings: mute }]);
  });

  it("shows the alert on a press with no device", async () => {
    const key = recordMuteKey();
    await keys.press(key.port, { ...mute, device: "" });

    expect(key.alerts()).toBe(1);
    expect(failures.map(({ error }) => error.kind)).toEqual(["invalid-settings"]);
    expect(writes()).toEqual([]);
  });
});
