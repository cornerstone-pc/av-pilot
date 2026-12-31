import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { createRawOscKeys, type RawOscFailure } from "../../src/actions/raw-osc-keys";
import { createX32Clients } from "../../src/actions/x32-clients";
import { createX32Client, type OscMessage } from "../../src/devices/x32";
import { recordCameraKey } from "../fakes/camera-key";
import { startX32Server } from "../fakes/x32-server";

const fader = "/ch/01/mix/fader";
const faderHalf = { device: "X32", address: fader, args: [{ type: "f", value: 0.5 }] };
const nearestStepToHalf = Math.fround(512 / 1023);

describe("createRawOscKeys", () => {
  let server: Awaited<ReturnType<typeof startX32Server>>;
  let x32Clients: ReturnType<typeof createX32Clients>;
  let keys: ReturnType<typeof createRawOscKeys>;
  let clients: ReturnType<typeof createX32Client>[];
  let failures: RawOscFailure[];

  function rawPackets(): string[] {
    return server.packets().map(({ raw }) => raw.toString("latin1"));
  }

  beforeEach(async () => {
    clients = [];
    failures = [];
    server = await startX32Server();
    x32Clients = createX32Clients((options) => {
      const client = createX32Client(options);
      clients.push(client);
      return client;
    });
    keys = createRawOscKeys(x32Clients, (failure) => failures.push(failure));
    x32Clients.setProfiles([{ kind: "x32", name: "X32", host: "127.0.0.1", port: server.port }]);
  });

  afterEach(async () => {
    await Promise.all(clients.map((client) => client.close()));
    await server.stop();
  });

  it("sends the float 0.5 to the fader of channel 1 as one exact packet", async () => {
    const key = recordCameraKey();
    await keys.press(key.port, faderHalf);
    await server.waitForPackets(fader, 1);

    expect(rawPackets()).toEqual(["/ch/01/mix/fader\0\0\0\0,f\0\0\x3f\0\0\0"]);
    expect(server.faderLevel(fader)).toBe(nearestStepToHalf);
    expect(key.marks()).toEqual(["ok"]);
    expect(failures).toEqual([]);
  });

  it("mutes group 3 with the int 1", async () => {
    const key = recordCameraKey();
    const address = "/config/mute/3";
    await keys.press(key.port, { device: "X32", address, args: [{ type: "i", value: 1 }] });
    await server.waitForPackets(address, 1);

    expect(rawPackets()).toEqual(["/config/mute/3\0\0,i\0\0\0\0\0\x01"]);
    expect(server.isMuteGroupActive(address)).toBe(true);
    expect(key.marks()).toEqual(["ok"]);
  });

  it("sends four arguments in the order of the settings", async () => {
    const key = recordCameraKey();
    const args: OscMessage["args"] = [
      { type: "s", value: "Vocal" },
      { type: "i", value: -2 },
      { type: "f", value: 0.5 },
      { type: "s", value: "" },
    ];
    await keys.press(key.port, { device: "X32", address: "/test", args });
    const [packet] = await server.waitForPackets("/test", 1);

    expect(packet?.decoded).toEqual({ kind: "message", address: "/test", args });
    expect(key.marks()).toEqual(["ok"]);
  });

  it("sends an address with no arguments", async () => {
    const key = recordCameraKey();
    await keys.press(key.port, { device: "X32", address: "/info", args: [] });
    await server.waitForPackets("/info", 1);

    expect(rawPackets()).toEqual(["/info\0\0\0,\0\0\0"]);
    expect(key.marks()).toEqual(["ok"]);
  });

  it.each<[string, object, RawOscFailure["error"]["kind"]]>([
    ["no settings", {}, "invalid-settings"],
    ["an address with no leading slash", { ...faderHalf, address: "ch/01" }, "invalid-settings"],
    ["a device with no profile", { ...faderHalf, device: "Spare X32" }, "unknown-device"],
    [
      "a text that OSC cannot hold",
      { ...faderHalf, args: [{ type: "s", value: "a\0b" }] },
      "invalid-message",
    ],
  ])("shows the alert and sends nothing with %s", async (_case, invalid, kind) => {
    const mixer = { kind: "x32", name: "X32", host: "127.0.0.1", port: server.port } as const;
    x32Clients.setProfiles([mixer, { ...mixer, name: "Monitor X32" }]);
    const key = recordCameraKey();
    await keys.press(key.port, invalid);
    await keys.press(recordCameraKey().port, { device: "X32", address: "/info", args: [] });
    await server.waitForPackets("/info", 1);

    expect(key.marks()).toEqual(["alert"]);
    expect(failures.map(({ error }) => error.kind)).toEqual([kind]);
    expect(server.packets()).toHaveLength(1);
  });

  it("shows the alert when the send fails", async () => {
    const key = recordCameraKey();
    await Promise.all(clients.map((client) => client.close()));
    await keys.press(key.port, faderHalf);

    expect(key.marks()).toEqual(["alert"]);
    expect(failures).toMatchObject([{ error: { kind: "closed" }, settings: faderHalf }]);
  });
});
