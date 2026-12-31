import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { createFadeFaderKeys } from "../../src/actions/fade-fader-keys";
import { createMuteChannelKeys } from "../../src/actions/mute-channel-keys";
import { createMuteGroupKeys } from "../../src/actions/mute-group-keys";
import { createRawOscKeys } from "../../src/actions/raw-osc-keys";
import { createRecorderKeys } from "../../src/actions/recorder-keys";
import { createX32Clients } from "../../src/actions/x32-clients";
import { createX32Client } from "../../src/devices/x32";
import { waitUntil } from "../../verify/wait";
import { recordCameraKey } from "../fakes/camera-key";
import { openUdpClient } from "../fakes/clients";
import { recordMuteKey } from "../fakes/mute-key";
import { recordRecorderKey } from "../fakes/recorder-key";
import { startX32Server } from "../fakes/x32-server";

const muteGroupSettings = { device: "X32", group: 2, mode: "mute" };
const muteChannelSettings = { device: "X32", strip: "/ch/01", mode: "mute" };
const recorderSettings = { device: "X32", mode: "record" };
const activateGroupPacket = Buffer.from("/config/mute/2\0\0,i\0\0\0\0\0\x01");
const muteChannelPacket = Buffer.from("/ch/01/mix/on\0\0\0,i\0\0\0\0\0\0");
const recordPacket = Buffer.from("/-stat/tape/state\0\0\0,i\0\0\0\0\0\x04");

describe("the X32 actions on one console", () => {
  let server: Awaited<ReturnType<typeof startX32Server>>;
  let clients: ReturnType<typeof createX32Client>[];
  let failures: unknown[];
  let x32Clients: ReturnType<typeof createX32Clients>;

  function reportFailure(failure: unknown): void {
    failures.push(failure);
  }

  async function showKeys(device = "X32") {
    const muteGroupKeys = createMuteGroupKeys(x32Clients, reportFailure);
    x32Clients.setProfiles([{ kind: "x32", name: "X32", host: "127.0.0.1", port: server.port }]);
    const muteChannelKeys = createMuteChannelKeys(x32Clients, reportFailure);
    const recorderKeys = createRecorderKeys({ clients: x32Clients, reportFailure });
    await Promise.all(
      [muteGroupKeys, muteChannelKeys, recorderKeys].map((keys) => keys.readConsoles()),
    );
    const group = recordMuteKey();
    const channel = recordMuteKey();
    const recorder = recordRecorderKey();
    await muteGroupKeys.show("group", group.port, { ...muteGroupSettings, device });
    await muteChannelKeys.show("channel", channel.port, { ...muteChannelSettings, device });
    await recorderKeys.show("recorder", recorder.port, { ...recorderSettings, device });
    return { group, channel, recorder, muteChannelKeys };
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
  });

  afterEach(async () => {
    await Promise.all(clients.map((client) => client.close()));
    await server.stop();
  });

  it.each([
    ["the device name", "X32"],
    ["a stale device name", "Booth X32"],
  ])("follows the console with one subscription and %s", async (_case, device) => {
    const { group, channel, recorder } = await showKeys(device);
    expect([group.state(), channel.state(), recorder.state()]).toEqual([0, 0, 0]);

    const other = await openUdpClient(server.port);
    other.send(activateGroupPacket);
    await waitUntil("the group key shows the mute", () => group.state() === 1);
    expect([channel.state(), recorder.state()]).toEqual([0, 0]);
    other.send(muteChannelPacket);
    await waitUntil("the channel key shows the mute", () => channel.state() === 1);
    expect(recorder.state()).toBe(0);
    other.send(recordPacket);
    await waitUntil("the recorder key shows the recording", () => recorder.state() === 1);
    await other.close();

    expect(failures).toEqual([]);
    expect(server.subscriberCount()).toBe(1);
  });

  it.each([
    ["the device name", "X32"],
    ["a stale device name", "Booth X32"],
  ])("shows a change that a Raw OSC key with %s sends", async (_case, device) => {
    const { group, channel, recorder } = await showKeys();
    const rawOscKeys = createRawOscKeys(x32Clients, reportFailure);
    const { port } = recordCameraKey();

    await rawOscKeys.press(port, {
      device,
      address: "/config/mute/2",
      args: [{ type: "i", value: 1 }],
    });
    await waitUntil("the group key shows the mute", () => group.state() === 1);
    await rawOscKeys.press(port, {
      device,
      address: "/ch/01/mix/on",
      args: [{ type: "i", value: 0 }],
    });
    await waitUntil("the channel key shows the mute", () => channel.state() === 1);
    await rawOscKeys.press(port, {
      device,
      address: "/-stat/tape/state",
      args: [{ type: "i", value: 4 }],
    });
    await waitUntil("the recorder key shows the recording", () => recorder.state() === 1);

    expect(failures).toEqual([]);
  });

  it("keeps a fade when another key sends", async () => {
    const { channel, muteChannelKeys } = await showKeys();
    const fadeFaderKeys = createFadeFaderKeys(x32Clients, reportFailure);
    fadeFaderKeys.press(recordCameraKey().port, {
      device: "X32",
      strip: "/ch/01",
      levelDb: 10,
      durationSeconds: 0.5,
    });
    await waitUntil("the fade starts", () => server.faderWrites().length > 0);

    await muteChannelKeys.press(channel.port, muteChannelSettings);
    expect(channel.state()).toBe(1);
    expect(server.faderLevel("/ch/01/mix/fader")).toBeLessThan(1);

    await waitUntil("the fade ends", () => server.faderLevel("/ch/01/mix/fader") === 1);
    expect(failures).toEqual([]);
  });
});
