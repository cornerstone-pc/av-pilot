import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import {
  createOneSpeakerKeys,
  type KeyPort,
  type OneSpeakerFailure,
} from "../../src/actions/one-speaker-keys";
import { createX32Clients } from "../../src/actions/x32-clients";
import { createOneSpeaker } from "../../src/config/one-speaker";
import { createX32Client } from "../../src/devices/x32";
import { openSettings } from "../fakes/settings";
import { startX32Server } from "../fakes/x32-server";

const settings = { device: "X32", groups: { notInUse: 2, inUse: 3 } };

function recordKey() {
  const marks: ("on" | "off" | "alert")[] = [];
  const port: KeyPort = {
    showSwitch: (isOn) => void marks.push(isOn ? "on" : "off"),
    showAlert: () => void marks.push("alert"),
  };
  return { port, marks };
}

describe("createOneSpeakerKeys", () => {
  let server: Awaited<ReturnType<typeof startX32Server>>;
  let clients: ReturnType<typeof createX32Client>[];
  let x32Clients: ReturnType<typeof createX32Clients>;
  let stored: ReturnType<typeof openSettings>;
  let failures: OneSpeakerFailure[];

  function openKeys() {
    return createOneSpeakerKeys(
      x32Clients,
      createOneSpeaker(stored.withSettings, x32Clients.nameOf),
      (failure) => failures.push(failure),
    );
  }

  function connect(...names: string[]): void {
    x32Clients.setProfiles(
      names.map((name) => ({ kind: "x32", name, host: "127.0.0.1", port: server.port })),
    );
  }

  beforeEach(async () => {
    clients = [];
    failures = [];
    stored = openSettings();
    server = await startX32Server();
    x32Clients = createX32Clients((profile) => {
      const client = createX32Client({ ...profile, queryTimeoutMs: 150 });
      clients.push(client);
      return client;
    });
    connect("X32", "Monitor X32");
  });

  afterEach(async () => {
    await Promise.all(clients.map((client) => client.close()));
    await server.stop();
  });

  it("turns the switch on, then off, and sends nothing to the console", async () => {
    const keys = openKeys();
    const key = recordKey();
    await keys.show("key", key.port, settings);
    await keys.press(key.port, settings);
    await keys.press(key.port, settings);
    await clients[0]?.query("/info");

    expect(key.marks).toEqual(["off", "on", "off"]);
    expect(server.packets().map(({ decoded }) => decoded)).toEqual([
      { kind: "message", address: "/info", args: [] },
    ]);
    expect(failures).toEqual([]);
  });

  it("shows the stored switch after a restart", async () => {
    await openKeys().press(recordKey().port, settings);
    const key = recordKey();
    await openKeys().show("key", key.port, settings);

    expect(key.marks).toEqual(["on"]);
  });

  it("shows the switch on each key of the same device", async () => {
    const keys = openKeys();
    const [first, second, monitor, hidden] = [recordKey(), recordKey(), recordKey(), recordKey()];
    await keys.show("first", first.port, settings);
    await keys.show("second", second.port, settings);
    await keys.show("monitor", monitor.port, { ...settings, device: "Monitor X32" });
    await keys.show("hidden", hidden.port, settings);
    keys.hide("hidden");
    await keys.press(first.port, settings);

    expect(first.marks).toEqual(["off", "on"]);
    expect(second.marks).toEqual(["off", "on"]);
    expect(monitor.marks).toEqual(["off", "off"]);
    expect(hidden.marks).toEqual(["off"]);
  });

  it("shows the switch of the only device when the device list loads", async () => {
    connect("X32");
    await openKeys().press(recordKey().port, settings);
    connect();
    const keys = openKeys();
    const key = recordKey();
    await keys.show("key", key.port, { ...settings, device: "Booth X32" });
    connect("X32");
    await keys.showKeys();

    expect(key.marks).toEqual(["off", "on"]);
  });

  it("changes the stored groups when the panel changes them with the switch on", async () => {
    const keys = openKeys();
    const key = recordKey();
    await keys.press(key.port, settings);
    const groups = { notInUse: 4, inUse: 3 };
    await keys.change("key", key.port, { ...settings, groups });

    expect(stored.settings()).toEqual({ devices: [], oneSpeaker: { X32: groups } });
    expect(key.marks).toEqual(["on"]);
  });

  it("keeps the stored groups when the panel shows one group two times", async () => {
    const keys = openKeys();
    const key = recordKey();
    await keys.press(key.port, settings);
    await keys.change("key", key.port, { ...settings, groups: { notInUse: 3, inUse: 3 } });

    expect(stored.settings()).toEqual({ devices: [], oneSpeaker: { X32: settings.groups } });
  });

  it.each<[string, object, OneSpeakerFailure["error"]["kind"]]>([
    ["no settings", {}, "invalid-settings"],
    ["a device with no profile", { ...settings, device: "Spare X32" }, "unknown-device"],
    ["one group two times", { ...settings, groups: { notInUse: 3, inUse: 3 } }, "same-group"],
  ])("shows the alert and stores nothing with %s", async (_case, invalid, kind) => {
    const key = recordKey();
    await openKeys().press(key.port, invalid);

    expect(key.marks).toEqual(["alert"]);
    expect(stored.writeCount()).toBe(0);
    expect(failures.map(({ error }) => error.kind)).toEqual([kind]);
  });
});
