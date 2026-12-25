import { describe, expect, it } from "bun:test";
import { deviceOptions } from "../../src/panel/device-options";

const mixer = { kind: "x32", name: "X32", host: "192.0.2.20" };
const monitorMixer = { ...mixer, name: "Monitor X32" };
const spotify = { kind: "spotify", name: "Spotify", clientId: "example-client-id" };
const mixerOption = { value: "X32", label: "X32", isDisabled: false };

describe("deviceOptions", () => {
  it("lists only the X32 profiles", () => {
    expect(deviceOptions({ devices: [mixer, spotify, monitorMixer] }, "X32")).toEqual([
      mixerOption,
      { value: "Monitor X32", label: "Monitor X32", isDisabled: false },
    ]);
  });

  it.each([
    ["no settings", {}],
    ["no X32 profile", { devices: [spotify] }],
    ["invalid settings", { devices: "X32" }],
  ])("shows one disabled line with %s", (_case, globalSettings) => {
    expect(deviceOptions(globalSettings, "")).toEqual([
      { value: "", label: "No X32 device profile", isDisabled: true },
    ]);
  });

  it("asks for a device when the key has none", () => {
    expect(deviceOptions({ devices: [mixer] }, "")).toEqual([
      { value: "", label: "Select a device", isDisabled: true },
      mixerOption,
    ]);
  });

  it("keeps a saved device that has no profile", () => {
    expect(deviceOptions({ devices: [mixer] }, "Old X32")).toEqual([
      { value: "Old X32", label: "Old X32 (no device profile)", isDisabled: true },
      mixerOption,
    ]);
  });
});
