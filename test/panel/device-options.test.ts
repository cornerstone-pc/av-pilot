import { describe, expect, it } from "bun:test";
import {
  deviceOptions,
  optionalDeviceOptions,
  selectedDevice,
} from "../../src/panel/device-options";

const mixer = { kind: "x32", name: "X32", host: "192.0.2.20" };
const monitorMixer = { ...mixer, name: "Monitor X32" };
const spotify = { kind: "spotify", name: "Spotify", clientId: "example-client-id" };
const camera = { kind: "ptzoptics", name: "Camera 1", host: "192.0.2.10" };
const mixerOption = { value: "X32", label: "X32", isDisabled: false };

describe("deviceOptions", () => {
  it("lists only the X32 profiles", () => {
    expect(deviceOptions({ devices: [mixer, spotify, monitorMixer] }, "X32", "x32")).toEqual([
      mixerOption,
      { value: "Monitor X32", label: "Monitor X32", isDisabled: false },
    ]);
  });

  it.each([
    ["no settings", {}],
    ["no X32 profile", { devices: [spotify] }],
    ["invalid settings", { devices: "X32" }],
  ])("shows one disabled line with %s", (_case, globalSettings) => {
    expect(deviceOptions(globalSettings, "", "x32")).toEqual([
      { value: "", label: "No X32 device profile", isDisabled: true },
    ]);
  });

  it("lists only the cameras for a camera key", () => {
    expect(deviceOptions({ devices: [mixer, camera] }, "Camera 1", "ptzoptics")).toEqual([
      { value: "Camera 1", label: "Camera 1", isDisabled: false },
    ]);
  });

  it("names the camera when a camera key has no profile to offer", () => {
    expect(deviceOptions({ devices: [mixer] }, "", "ptzoptics")).toEqual([
      { value: "", label: "No PTZOptics device profile", isDisabled: true },
    ]);
  });

  it("lists only the Spotify devices for a Spotify key", () => {
    expect(deviceOptions({ devices: [mixer, spotify] }, "Spotify", "spotify")).toEqual([
      { value: "Spotify", label: "Spotify", isDisabled: false },
    ]);
  });

  it("lists only the OBS devices for an OBS key", () => {
    const obs = { kind: "obs", name: "Booth OBS", host: "192.0.2.30" };
    expect(deviceOptions({ devices: [mixer, obs] }, "Booth OBS", "obs")).toEqual([
      { value: "Booth OBS", label: "Booth OBS", isDisabled: false },
    ]);
    expect(deviceOptions({ devices: [mixer] }, "", "obs")).toEqual([
      { value: "", label: "No OBS device profile", isDisabled: true },
    ]);
  });

  it("asks for a device when the key has none", () => {
    expect(deviceOptions({ devices: [mixer] }, "", "x32")).toEqual([
      { value: "", label: "Select a device", isDisabled: true },
      mixerOption,
    ]);
  });

  it("shows no stale name when the kind has only one device", () => {
    expect(deviceOptions({ devices: [mixer, camera] }, "Old X32", "x32")).toEqual([mixerOption]);
  });

  it("keeps a saved device that has no profile when the kind has two devices", () => {
    expect(deviceOptions({ devices: [mixer, monitorMixer] }, "Old X32", "x32")).toEqual([
      { value: "Old X32", label: "Old X32 (no device profile)", isDisabled: true },
      mixerOption,
      { value: "Monitor X32", label: "Monitor X32", isDisabled: false },
    ]);
  });
});

describe("selectedDevice", () => {
  it.each([
    ["the only device for a stale name", [mixer, camera], "Old X32", "X32"],
    ["the stale name with two devices", [mixer, monitorMixer], "Old X32", "Old X32"],
    ["no device for an empty name", [mixer], "", ""],
  ])("gives %s", (_case, devices, savedDevice, selected) => {
    expect(selectedDevice({ devices }, savedDevice, "x32")).toBe(selected);
  });
});

describe("optionalDeviceOptions", () => {
  const field = { deviceKind: "ptzoptics", emptyLabel: "No camera" } as const;
  const noCamera = { value: "", label: "No camera", isDisabled: false };
  const cameraOption = { value: "Camera 1", label: "Camera 1", isDisabled: false };

  it.each(["", "Camera 1"])("offers the empty choice first with %j saved", (savedDevice) => {
    expect(optionalDeviceOptions({ devices: [mixer, camera] }, savedDevice, field)).toEqual([
      noCamera,
      cameraOption,
    ]);
  });

  it("offers only the empty choice with no profile", () => {
    expect(optionalDeviceOptions({}, "", field)).toEqual([noCamera]);
  });

  it("shows no stale name when the kind has only one device", () => {
    expect(optionalDeviceOptions({ devices: [camera] }, "Old camera", field)).toEqual([
      noCamera,
      cameraOption,
    ]);
  });

  it("keeps a saved device that has no profile when the kind has two devices", () => {
    const devices = [camera, { ...camera, name: "Camera 2" }];
    expect(optionalDeviceOptions({ devices }, "Old camera", field)).toEqual([
      noCamera,
      { value: "Old camera", label: "Old camera (no device profile)", isDisabled: true },
      cameraOption,
      { value: "Camera 2", label: "Camera 2", isDisabled: false },
    ]);
  });
});
