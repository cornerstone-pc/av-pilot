import { describe, expect, it } from "bun:test";
import { saveDevicesMessageSchema, saveDevicesReplySchema } from "../../src/config/device-messages";

const mixer = { kind: "x32", name: "X32", host: "not checked here", port: 0 };

describe("saveDevicesMessageSchema", () => {
  it.each([
    { event: "saveDevices", devices: [] },
    { event: "saveDevices", devices: [mixer, { kind: "ptzoptics" }, { kind: "spotify" }] },
  ])("keeps each field of %j", (message) => {
    expect<unknown>(saveDevicesMessageSchema.safeParse(message)).toEqual({
      success: true,
      data: message,
    });
  });

  it.each([
    null,
    {},
    { event: "saveDevices" },
    { event: "other", devices: [mixer] },
    { event: "saveDevices", devices: [{ kind: "projector", name: "Projector" }] },
  ])("rejects %j", (message) => {
    expect(saveDevicesMessageSchema.safeParse(message).success).toBe(false);
  });
});

describe("saveDevicesReplySchema", () => {
  it.each([
    { event: "devicesSaved" },
    { event: "devicesRejected", message: "Check the host: Invalid hostname" },
  ])("accepts %j", (reply) => {
    expect(saveDevicesReplySchema.safeParse(reply)).toMatchObject({ success: true, data: reply });
  });

  it.each([
    null,
    { event: "other" },
    { event: "devicesRejected" },
    { event: "devicesRejected", message: "" },
  ])("rejects %j", (reply) => {
    expect(saveDevicesReplySchema.safeParse(reply).success).toBe(false);
  });
});
