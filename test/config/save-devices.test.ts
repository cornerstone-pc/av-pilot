import { describe, expect, it } from "bun:test";
import type { SaveDevicesReply } from "../../src/config/device-messages";
import { saveDevices, type SaveDevicesPort } from "../../src/config/save-devices";

const mixer = { kind: "x32", name: "X32", host: "192.0.2.20", port: 10023 } as const;
const camera = {
  kind: "ptzoptics",
  name: "Camera 1",
  host: "192.0.2.10",
  protocol: "visca-tcp",
  port: 5678,
} as const;
const spotify = {
  kind: "spotify",
  name: "Spotify",
  clientId: "example-client-id",
  note: "keep this",
} as const;

async function save(payload: unknown, stored: unknown = {}) {
  const written: unknown[] = [];
  const replies: SaveDevicesReply[] = [];
  const port: SaveDevicesPort = {
    readSettings: async () => stored,
    async writeSettings(settings) {
      written.push(settings);
    },
    async answer(reply) {
      replies.push(reply);
    },
  };
  await saveDevices(payload, port);
  return { written, replies };
}

function message(...devices: object[]) {
  return { event: "saveDevices", devices };
}

function rejection(text: string) {
  return [{ event: "devicesRejected" as const, message: expect.stringContaining(text) }];
}

describe("saveDevices", () => {
  it("writes a valid list and answers ok", async () => {
    expect(await save(message(mixer, camera))).toEqual({
      written: [{ devices: [mixer, camera] }],
      replies: [{ event: "devicesSaved" }],
    });
  });

  it("writes the values that the parser returns", async () => {
    const { written } = await save(message({ kind: "x32", name: " X32 ", host: mixer.host }));

    expect(written).toEqual([{ devices: [mixer] }]);
  });

  it.each([
    ["a bad host", [{ ...mixer, host: "http://192.0.2.20" }], "Check the host: "],
    ["a blank name", [{ ...mixer, name: " " }], "Check the name: "],
    ["no port", [{ ...camera, port: 0 }], "Check the port: "],
    ["a duplicate name", [mixer, { ...camera, name: "X32" }], "Each device name must be unique"],
    ["the name of the Spotify profile", [{ ...mixer, name: "Spotify" }], "must be unique"],
  ])("does not write a list with %s", async (_case, devices, text) => {
    expect(await save(message(...devices), { devices: [spotify] })).toEqual({
      written: [],
      replies: rejection(text),
    });
  });

  it("answers with one line of text", async () => {
    const { replies } = await save(message({ ...mixer, host: "a b", port: 0 }));

    expect(replies).toEqual([
      { event: "devicesRejected", message: expect.not.stringContaining("\n") },
    ]);
  });

  it.each([
    ["adds a device", [mixer, camera]],
    ["removes each device", []],
  ])("keeps the Spotify profile and other settings when the panel %s", async (_case, devices) => {
    const stored = { devices: [spotify, mixer], theme: "dark" };

    expect((await save(message(...devices), stored)).written).toEqual([
      { theme: "dark", devices: [...devices, spotify] },
    ]);
  });

  it.each([
    ["a Spotify profile", message({ ...spotify, clientId: "changed" })],
    ["an unknown event", { ...message(mixer), event: "other" }],
    ["no list", { event: "saveDevices" }],
    ["no message", null],
  ])("does not write a panel message with %s", async (_case, payload) => {
    const { written, replies } = await save(payload, { devices: [spotify] });

    expect(written).toEqual([]);
    expect(replies).toEqual(rejection("message"));
  });

  it("does not write over stored settings that it cannot read", async () => {
    const { written, replies } = await save(message(mixer), { devices: "X32" });

    expect(written).toEqual([]);
    expect(replies).toEqual(rejection("saved settings"));
  });
});
