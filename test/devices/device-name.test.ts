import { describe, expect, it } from "bun:test";
import { resolveDeviceName } from "../../src/devices/device-name";

describe("resolveDeviceName", () => {
  it.each([
    ["an exact match", "X32", ["Monitor X32", "X32"], "X32"],
    ["the only device for a stale name", "Booth X32", ["X32"], "X32"],
    ["an empty name", "", ["X32"], ""],
    ["a stale name with no device", "Booth X32", [], "Booth X32"],
    ["a stale name with two devices", "Booth X32", ["X32", "Monitor X32"], "Booth X32"],
  ])("gives %s", (_case, savedName, names, name) => {
    expect(resolveDeviceName(savedName, names)).toBe(name);
  });
});
