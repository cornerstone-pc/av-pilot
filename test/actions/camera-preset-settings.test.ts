import { describe, expect, it } from "bun:test";
import { parseCameraPresetSettings } from "../../src/actions/camera-preset-settings";

const settings = { device: "Camera 1", preset: 5 };

describe("parseCameraPresetSettings", () => {
  it.each([settings, { ...settings, preset: 0 }, { ...settings, preset: 89 }])(
    "accepts %j",
    (valid) => {
      expect(parseCameraPresetSettings(valid)).toEqual({ ok: true, settings: valid });
    },
  );

  it.each([
    ["an empty setting", {}, "device"],
    ["an empty device", { ...settings, device: "" }, "device"],
    ["no preset", { device: "Camera 1" }, "preset"],
    ["preset -1", { ...settings, preset: -1 }, "preset"],
    ["preset 90", { ...settings, preset: 90 }, "preset"],
    ["a preset between two presets", { ...settings, preset: 5.5 }, "preset"],
    ["a preset as text", { ...settings, preset: "5" }, "preset"],
  ])("rejects %s and names the field", (_case, invalid, field) => {
    expect(parseCameraPresetSettings(invalid)).toMatchObject({
      ok: false,
      error: { kind: "invalid-settings", message: expect.stringContaining(field) },
    });
  });
});
