import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import {
  confirmIntervalMs,
  confirmLimitMs,
  createRecorderKeys,
  type RecorderFailure,
} from "../../src/actions/recorder-keys";
import { createX32Clients } from "../../src/actions/x32-clients";
import { createX32Client } from "../../src/devices/x32";
import { waitUntil } from "../../verify/wait";
import { openSilentUdpServer, openUdpClient } from "../fakes/clients";
import { recordRecorderKey } from "../fakes/recorder-key";
import { withProfiles } from "../fakes/x32-keys";
import { startX32Server } from "../fakes/x32-server";

const record = { device: "X32", mode: "record" } as const;
const stop = { device: "X32", mode: "stop" } as const;
const toggle = { device: "X32", mode: "toggle" } as const;

const usbQueryPacket = Buffer.from("/-stat/usbmounted\0\0\0");
const tapeQueryPacket = Buffer.from("/-stat/tape/state\0\0\0");

function tapePacket(state: number): Buffer {
  return Buffer.concat([tapeQueryPacket, Buffer.from([0x2c, 0x69, 0, 0, 0, 0, 0, state])]);
}

function elapsedPacket(seconds: number): Buffer {
  const value = Buffer.alloc(4);
  value.writeInt32BE(seconds);
  return Buffer.concat([Buffer.from("/-stat/tape/etime\0\0\0,i\0\0"), value]);
}

function profile(port: number, name = "X32") {
  return { kind: "x32", name, host: "127.0.0.1", port } as const;
}

describe("createRecorderKeys", () => {
  let server: Awaited<ReturnType<typeof startX32Server>>;
  let keys: ReturnType<typeof createKeys>;
  let clients: ReturnType<typeof createX32Client>[];
  let failures: RecorderFailure[];
  let waits: number[];
  let duringWait: () => Promise<void>;

  function createKeys(
    options: { queryTimeoutMs?: number; wait?: (ms: number) => Promise<void> } = {},
  ) {
    const { queryTimeoutMs, wait } = options;
    const x32Clients = createX32Clients((profileOptions) => {
      const client = createX32Client({ ...profileOptions, queryTimeoutMs });
      clients.push(client);
      return client;
    });
    return withProfiles(
      x32Clients,
      createRecorderKeys({
        clients: x32Clients,
        reportFailure: (failure) => failures.push(failure),
        wait,
      }),
    );
  }

  function writes(): Buffer[] {
    return server
      .packets()
      .flatMap(({ raw, decoded }) =>
        decoded.kind === "message" && decoded.args.length > 0 ? [raw] : [],
      );
  }

  async function changeOnConsole(...packets: Buffer[]): Promise<void> {
    const other = await openUdpClient(server.port);
    for (const packet of packets) {
      other.send(packet);
    }
    other.send(tapeQueryPacket);
    await other.receive();
    await other.close();
  }

  beforeEach(async () => {
    clients = [];
    failures = [];
    waits = [];
    duringWait = async () => {};
    server = await startX32Server();
    keys = createKeys({
      queryTimeoutMs: 150,
      async wait(ms) {
        waits.push(ms);
        await duringWait();
      },
    });
    await keys.setProfiles([profile(server.port)]);
  });

  afterEach(async () => {
    await Promise.all(clients.map((client) => client.close()));
    await server.stop();
  });

  it.each([
    [0, 0],
    [2, 0],
    [3, 0],
    [4, 1],
  ] as const)("reads state %i when a key appears and shows image %i", async (state, image) => {
    await changeOnConsole(tapePacket(state));
    const key = recordRecorderKey();
    await keys.show("key", key.port, record);

    expect(key.state()).toBe(image);
    expect(key.alerts()).toBe(0);
  });

  it("shows the state of a key that appears before the devices load", async () => {
    const early = createKeys();
    const key = recordRecorderKey();
    await early.show("key", key.port, record);
    expect(key.alerts()).toBe(0);

    await early.setProfiles([profile(server.port)]);
    expect(key.state()).toBe(0);
  });

  it("records one time on two presses in the mode Record", async () => {
    const key = recordRecorderKey();
    await keys.show("key", key.port, record);
    await keys.press(key.port, record);

    expect(writes()).toEqual([tapePacket(4)]);
    expect(server.tapeState()).toBe(4);
    expect(key.state()).toBe(1);

    await keys.press(key.port, record);

    expect(writes()).toEqual([tapePacket(4)]);
    expect(key.state()).toBe(1);
    expect(key.alerts()).toBe(0);
  });

  it("records one time on two presses at the same moment", async () => {
    const key = recordRecorderKey();
    await Promise.all([keys.press(key.port, record), keys.press(key.port, record)]);

    expect(writes()).toEqual([tapePacket(4)]);
    expect(key.alerts()).toBe(0);
  });

  it.each([3, 4])("stops a recording in state %i", async (state) => {
    await changeOnConsole(tapePacket(state));
    const key = recordRecorderKey();
    await keys.show("key", key.port, stop);
    await keys.press(key.port, stop);

    expect(writes()).toEqual([tapePacket(state), tapePacket(0)]);
    expect(server.tapeState()).toBe(0);
    expect(key.state()).toBe(0);
    expect(key.alerts()).toBe(0);
  });

  it.each([0, 1, 2, 5, 6])("sends no stop in state %i", async (state) => {
    await changeOnConsole(tapePacket(state));
    const key = recordRecorderKey();
    await keys.press(key.port, stop);

    expect(writes()).toEqual([tapePacket(state)]);
    expect(key.alerts()).toBe(0);
  });

  it("toggles the recording on each press", async () => {
    const key = recordRecorderKey();
    await keys.show("key", key.port, toggle);
    await keys.press(key.port, toggle);
    expect(key.state()).toBe(1);

    await keys.press(key.port, toggle);
    expect(key.state()).toBe(0);
    expect(writes()).toEqual([tapePacket(4), tapePacket(0)]);
    expect(key.alerts()).toBe(0);
  });

  it.each([record, toggle])("sends no write with no USB stick: %j", async (settings) => {
    server.setRecorderConditions({ isUsbMounted: false });
    const key = recordRecorderKey();
    await keys.press(key.port, settings);

    expect(writes()).toEqual([]);
    expect(key.alerts()).toBe(1);
    expect(failures).toEqual([{ error: { kind: "no-usb-stick" }, settings }]);
  });

  it("stops a recording without a check of the USB stick", async () => {
    await changeOnConsole(tapePacket(4));
    server.setRecorderConditions({ isUsbMounted: false });
    const key = recordRecorderKey();
    await keys.press(key.port, stop);

    expect(server.tapeState()).toBe(0);
    expect(server.packets().filter(({ raw }) => raw.equals(usbQueryPacket))).toEqual([]);
    expect(key.alerts()).toBe(0);
  });

  it.each([
    [0, record, "not-recording"],
    [4, stop, "not-stopped"],
  ] as const)("alerts when the console stays in state %i", async (state, settings, kind) => {
    await changeOnConsole(tapePacket(state));
    server.setRecorderConditions({ isRecorderStuck: true });
    const key = recordRecorderKey();
    await keys.press(key.port, settings);

    expect(waits).toEqual(Array(confirmLimitMs / confirmIntervalMs).fill(confirmIntervalMs));
    expect(key.alerts()).toBe(1);
    expect(failures).toEqual([{ error: { kind }, settings }]);
    expect(server.tapeState()).toBe(state);
  });

  it("waits for a console that starts late", async () => {
    server.setRecorderConditions({ isRecorderStuck: true });
    duringWait = async () => {
      if (waits.length === 3) {
        server.setRecorderConditions({ isRecorderStuck: false });
        await changeOnConsole(tapePacket(4));
      }
    };
    const key = recordRecorderKey();
    await keys.show("key", key.port, record);
    await keys.press(key.port, record);

    expect(waits).toHaveLength(3);
    expect(key.state()).toBe(1);
    expect(key.alerts()).toBe(0);
  });

  it("shows a press on each other key of the console", async () => {
    const child = recordRecorderKey();
    const overview = recordRecorderKey();
    await keys.show("child", child.port, record);
    await keys.show("overview", overview.port, toggle);
    await keys.press(child.port, record);

    expect(overview.state()).toBe(1);
  });

  it("follows a change from a second client until the key disappears", async () => {
    const key = recordRecorderKey();
    const hidden = recordRecorderKey();
    await keys.show("key", key.port, record);
    await keys.show("hidden", hidden.port, record);
    keys.hide("hidden");
    await server.waitForPackets("/xremote", 1);

    await changeOnConsole(tapePacket(4));
    await waitUntil("the key shows the recording", () => key.state() === 1);
    await changeOnConsole(tapePacket(0));
    await waitUntil("the key shows the idle image", () => key.state() === 0);
    expect(hidden.state()).toBe(0);
    expect(hidden.title()).toBeUndefined();
  });

  it.each([
    [0, "0:00"],
    [9, "0:09"],
    [75, "1:15"],
    [3600, "60:00"],
  ])("shows %i seconds as %s, and clears the title at the end", async (seconds, title) => {
    const key = recordRecorderKey();
    await keys.show("key", key.port, record);
    await server.waitForPackets("/xremote", 1);

    await changeOnConsole(tapePacket(4), elapsedPacket(seconds + 1), elapsedPacket(seconds));
    await waitUntil(`the title is ${title}`, () => key.title() === title);
    await changeOnConsole(tapePacket(0));
    await waitUntil("the key has no title", () => key.title() === undefined);
  });

  it("shows no elapsed time while the console does not record", async () => {
    const key = recordRecorderKey();
    await keys.show("key", key.port, record);
    await server.waitForPackets("/xremote", 1);

    await changeOnConsole(elapsedPacket(75), tapePacket(4));
    await waitUntil("the key shows the recording", () => key.state() === 1);

    expect(key.title()).toBeUndefined();
  });

  it("shows the alert when the console does not answer", async () => {
    const silent = await openSilentUdpServer();
    await keys.setProfiles([profile(silent.port)]);
    const key = recordRecorderKey();
    await keys.press(key.port, record);
    await silent.close();

    expect(key.alerts()).toBe(1);
    expect(key.state()).toBeUndefined();
    expect(failures).toEqual([{ error: { kind: "timeout" }, settings: record }]);
  });

  it("shows the alert on a press with no device or an unknown device", async () => {
    await keys.setProfiles([profile(server.port), profile(server.port, "Monitor X32")]);
    const key = recordRecorderKey();
    await keys.press(key.port, { ...record, device: "" });
    await keys.press(key.port, { ...record, device: "Other X32" });

    expect(key.alerts()).toBe(2);
    expect(failures.map(({ error }) => error.kind)).toEqual(["invalid-settings", "unknown-device"]);
    expect(server.packets().filter(({ raw }) => raw.equals(tapeQueryPacket))).toEqual([]);
  });
});
