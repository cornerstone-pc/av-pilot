import { describe, expect, it } from "bun:test";
import {
  connectionTestedMessageSchema,
  saveDevicesMessageSchema,
  saveDevicesReplySchema,
  testConnectionRequestSchema,
} from "../../src/config/device-messages";

const mixer = { kind: "x32", name: "X32", host: "not checked here", port: 0 };

describe("saveDevicesMessageSchema", () => {
  it.each([
    { event: "saveDevices", devices: [] },
    {
      event: "saveDevices",
      devices: [mixer, { kind: "ptzoptics" }, { kind: "spotify" }, { kind: "obs" }],
    },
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

describe("the messages of a connection test", () => {
  const reply = { event: "connectionTested", device: "X32", ok: true, message: "Connected" };

  it("accepts a request and a reply", () => {
    const request = { event: "testConnection", device: "X32" };
    expect<unknown>(testConnectionRequestSchema.parse(request)).toEqual(request);
    expect<unknown>(connectionTestedMessageSchema.parse(reply)).toEqual(reply);
  });

  it("rejects a request with no device and a reply with no message", () => {
    expect(testConnectionRequestSchema.safeParse({ event: "testConnection" }).success).toBe(false);
    expect(connectionTestedMessageSchema.safeParse({ ...reply, message: "" }).success).toBe(false);
  });
});
