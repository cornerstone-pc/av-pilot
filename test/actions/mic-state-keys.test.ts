import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { createMicStateKeys, type MicStateFailure } from "../../src/actions/mic-state-keys";
import type { MicStateSettings } from "../../src/actions/mic-state-settings";
import { createX32Clients } from "../../src/actions/x32-clients";
import { createOneSpeaker } from "../../src/config/one-speaker";
import { createX32Client } from "../../src/devices/x32";
import { recordCameraKey } from "../fakes/camera-key";
import { openSilentUdpServer } from "../fakes/clients";
import { openSettings } from "../fakes/settings";
import { startX32Server } from "../fakes/x32-server";

const preach: MicStateSettings = {
  device: "X32",
  groups: ["unmute", "mute", "mute", "mute", "keep", "keep"],
};
const muteAll: MicStateSettings = {
  device: "X32",
  groups: ["mute", "mute", "mute", "mute", "mute", "mute"],
};
const keepAll: MicStateSettings = {
  device: "X32",
  groups: ["keep", "keep", "keep", "keep", "keep", "keep"],
};
const firstSpeaker: MicStateSettings = {
  device: "X32",
  groups: ["unmute", "mute", "mute", "keep", "keep", "keep"],
};
const thirdSpeaker: MicStateSettings = {
  device: "X32",
  groups: ["mute", "mute", "unmute", "keep", "keep", "keep"],
};
const groupNumbers = [1, 2, 3, 4, 5, 6];
const stuckAddress = "/config/mute/4";
const speakerGroups = { notInUse: 2, inUse: 3 };

describe("createMicStateKeys", () => {
  let server: Awaited<ReturnType<typeof startX32Server>>;
  let x32Clients: ReturnType<typeof createX32Clients>;
  let keys: ReturnType<typeof createMicStateKeys>;
  let clients: ReturnType<typeof createX32Client>[];
  let failures: MicStateFailure[];
  let oneSpeaker: ReturnType<typeof createOneSpeaker>;

  function connect(port: number): void {
    x32Clients.setProfiles([{ kind: "x32", name: "X32", host: "127.0.0.1", port }]);
  }

  function messages(): string[] {
    return server
      .packets()
      .map(({ decoded }) =>
        decoded.kind === "message"
          ? [decoded.address, ...decoded.args.map(({ value }) => value)].join(" ")
          : decoded.kind,
      );
  }

  function activeGroups(): number[] {
    return groupNumbers.filter((group) => server.isMuteGroupActive(`/config/mute/${group}`));
  }

  beforeEach(async () => {
    clients = [];
    failures = [];
    server = await startX32Server();
    x32Clients = createX32Clients((profile) => {
      const client = createX32Client({ ...profile, queryTimeoutMs: 150 });
      clients.push(client);
      return client;
    });
    oneSpeaker = createOneSpeaker(openSettings().withSettings, x32Clients.nameOf);
    keys = createMicStateKeys(x32Clients, oneSpeaker, (failure) => failures.push(failure));
    connect(server.port);
  });

  afterEach(async () => {
    await Promise.all(clients.map((client) => client.close()));
    await server.stop();
  });

  it.each([
    ["the device name", "X32"],
    ["a stale device name", "Booth X32"],
  ])("sends the mutes, then the unmutes, then reads each group with %s", async (_case, device) => {
    await keys.press(recordCameraKey().port, muteAll);
    const firstMessage = messages().length;
    const key = recordCameraKey();
    await keys.press(key.port, { ...preach, device });

    expect(messages().slice(firstMessage)).toEqual([
      "/config/mute/2 1",
      "/config/mute/3 1",
      "/config/mute/4 1",
      "/config/mute/1 0",
      "/config/mute/2",
      "/config/mute/3",
      "/config/mute/4",
      "/config/mute/1",
    ]);
    expect(activeGroups()).toEqual([2, 3, 4, 5, 6]);
    expect(key.marks()).toEqual(["ok"]);
    expect(failures).toEqual([]);
  });

  it("mutes each group", async () => {
    const key = recordCameraKey();
    await keys.press(key.port, muteAll);

    expect(activeGroups()).toEqual(groupNumbers);
    expect(key.marks()).toEqual(["ok"]);
  });

  it("sends nothing and shows the OK mark when each group has no change", async () => {
    const key = recordCameraKey();
    await keys.press(key.port, keepAll);
    await clients[0]?.query("/info");

    expect(messages()).toEqual(["/info"]);
    expect(key.marks()).toEqual(["ok"]);
    expect(failures).toEqual([]);
  });

  it.each<[string, MicStateSettings["groups"], string[]]>([
    [
      "unmutes the group in use and mutes the other for Unmute and Mute",
      ["keep", "unmute", "mute", "keep", "keep", "keep"],
      ["/config/mute/2 1", "/config/mute/3 0"],
    ],
    [
      "unmutes only the group in use for Unmute and Unmute",
      ["keep", "unmute", "unmute", "keep", "keep", "keep"],
      ["/config/mute/2 1", "/config/mute/3 0"],
    ],
    [
      "unmutes the group in use and mutes the other for Unmute and No change",
      ["keep", "unmute", "keep", "keep", "keep", "keep"],
      ["/config/mute/2 1", "/config/mute/3 0"],
    ],
    [
      "does not change Mute and Unmute",
      ["keep", "mute", "unmute", "keep", "keep", "keep"],
      ["/config/mute/2 1", "/config/mute/3 0"],
    ],
    [
      "does not change Mute and Mute",
      ["keep", "mute", "mute", "keep", "keep", "keep"],
      ["/config/mute/2 1", "/config/mute/3 1"],
    ],
    [
      "does not change No change and Unmute",
      ["unmute", "keep", "unmute", "mute", "keep", "keep"],
      ["/config/mute/4 1", "/config/mute/1 0", "/config/mute/3 0"],
    ],
  ])("%s with the One Speaker switch on", async (_case, groups, writes) => {
    await oneSpeaker.toggle("X32", speakerGroups);
    const key = recordCameraKey();
    await keys.press(key.port, { device: "X32", groups });

    expect(messages().slice(0, writes.length)).toEqual(writes);
    expect(messages()).toHaveLength(writes.length * 2);
    expect(key.marks()).toEqual(["ok"]);
  });

  it.each([
    ["is off again", ["X32", "X32"]],
    ["is on for another console", ["Monitor X32"]],
  ])("does not change a step when the One Speaker switch %s", async (_case, presses) => {
    const mixer = { kind: "x32", name: "X32", host: "127.0.0.1", port: server.port } as const;
    x32Clients.setProfiles([mixer, { ...mixer, name: "Monitor X32" }]);
    for (const device of presses) {
      await oneSpeaker.toggle(device, speakerGroups);
    }
    await keys.press(recordCameraKey().port, {
      device: "X32",
      groups: ["keep", "unmute", "mute", "keep", "keep", "keep"],
    });

    expect(activeGroups()).toEqual([3]);
  });

  it.each([
    ["the device name", "X32"],
    ["a stale device name", "Booth X32"],
  ])("leaves the state of the second of two fast presses with %s", async (_case, device) => {
    const firstKey = recordCameraKey();
    const secondKey = recordCameraKey();
    await Promise.all([
      keys.press(firstKey.port, firstSpeaker),
      keys.press(secondKey.port, { ...thirdSpeaker, device }),
    ]);

    expect(activeGroups()).toEqual([1, 2]);
    expect([firstKey.marks(), secondKey.marks()]).toEqual([["ok"], ["ok"]]);
    expect(failures).toEqual([]);
  });

  it("reads the One Speaker switch at the turn of the press", async () => {
    const firstPress = keys.press(recordCameraKey().port, muteAll);
    const secondPress = keys.press(recordCameraKey().port, {
      device: "X32",
      groups: ["keep", "unmute", "mute", "keep", "keep", "keep"],
    });
    await server.waitForPackets("/config/mute/1", 1);
    await oneSpeaker.toggle("X32", speakerGroups);
    await Promise.all([firstPress, secondPress]);

    expect(activeGroups()).toEqual([1, 2, 4, 5, 6]);
  });

  it("runs a press after a press that gets no answer", async () => {
    const silent = await openSilentUdpServer();
    connect(silent.port);
    const firstKey = recordCameraKey();
    const secondKey = recordCameraKey();
    await Promise.all([
      keys.press(firstKey.port, firstSpeaker),
      keys.press(secondKey.port, thirdSpeaker),
    ]);
    connect(server.port);
    const thirdKey = recordCameraKey();
    await keys.press(thirdKey.port, thirdSpeaker);
    await silent.close();

    expect([firstKey.marks(), secondKey.marks()]).toEqual([["alert"], ["alert"]]);
    expect(thirdKey.marks()).toEqual(["ok"]);
    expect(activeGroups()).toEqual([1, 2]);
  });

  it("does not wait for a press on another console", async () => {
    const silent = await openSilentUdpServer();
    const mixer = { kind: "x32", name: "X32", host: "127.0.0.1", port: server.port } as const;
    x32Clients.setProfiles([mixer, { ...mixer, name: "Monitor X32", port: silent.port }]);
    const silentKey = recordCameraKey();
    const key = recordCameraKey();
    const silentPress = keys.press(silentKey.port, { ...firstSpeaker, device: "Monitor X32" });
    await keys.press(key.port, thirdSpeaker);

    expect(key.marks()).toEqual(["ok"]);
    expect(silentKey.marks()).toEqual([]);
    await silentPress;
    await silent.close();
    expect(silentKey.marks()).toEqual(["alert"]);
  });

  it("shows the alert when one group does not take the chosen state", async () => {
    await server.stop();
    server = await startX32Server({ stuckAddress });
    connect(server.port);
    const key = recordCameraKey();
    await keys.press(key.port, preach);

    expect(activeGroups()).toEqual([2, 3]);
    expect(key.marks()).toEqual(["alert"]);
    expect(failures).toEqual([
      { error: { kind: "wrong-state", address: stuckAddress }, settings: preach },
    ]);
  });

  it("shows the alert when the console does not answer", async () => {
    const silent = await openSilentUdpServer();
    connect(silent.port);
    const key = recordCameraKey();
    await keys.press(key.port, preach);
    await silent.close();

    expect(key.marks()).toEqual(["alert"]);
    expect(failures).toEqual([{ error: { kind: "timeout" }, settings: preach }]);
  });

  it("shows the alert when the send fails", async () => {
    const key = recordCameraKey();
    await Promise.all(clients.map((client) => client.close()));
    await keys.press(key.port, preach);

    expect(key.marks()).toEqual(["alert"]);
    expect(failures).toEqual([{ error: { kind: "closed" }, settings: preach }]);
  });

  it.each<[string, object, MicStateFailure["error"]["kind"]]>([
    ["no settings", {}, "invalid-settings"],
    ["a device with no profile", { ...preach, device: "Spare X32" }, "unknown-device"],
  ])("shows the alert and sends nothing with %s", async (_case, settings, kind) => {
    const mixer = { kind: "x32", name: "X32", host: "127.0.0.1", port: server.port } as const;
    x32Clients.setProfiles([mixer, { ...mixer, name: "Monitor X32" }]);
    const key = recordCameraKey();
    await keys.press(key.port, settings);
    await clients[0]?.query("/info");

    expect(messages()).toEqual(["/info"]);
    expect(key.marks()).toEqual(["alert"]);
    expect(failures.map(({ error }) => error.kind)).toEqual([kind]);
  });
});
