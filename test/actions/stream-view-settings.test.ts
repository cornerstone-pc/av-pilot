import { describe, expect, it } from "bun:test";
import { parseStreamViewSettings } from "../../src/actions/stream-view-settings";

const settings = {
  device: "Booth OBS",
  scene: "preach",
  camera: "Camera 1",
  preset: 3,
  coverScene: "black",
  coverSeconds: 1.5,
};

describe("parseStreamViewSettings", () => {
  it.each([
    settings,
    { ...settings, preset: 0, coverSeconds: 0 },
    { ...settings, preset: 89, coverSeconds: 10 },
    { device: "Booth OBS", scene: "outro", coverSeconds: 2 },
    { device: "Booth OBS", scene: "preach", camera: "Camera 1", coverSeconds: 2 },
  ])("accepts %j", (valid) => {
    expect<unknown>(parseStreamViewSettings(valid)).toEqual({ ok: true, settings: valid });
  });

  it("covers for 2 seconds with no saved cover time", () => {
    expect(parseStreamViewSettings({ device: "Booth OBS", scene: "outro" })).toEqual({
      ok: true,
      settings: { device: "Booth OBS", scene: "outro", coverSeconds: 2 },
    });
  });

  it.each([
    ["an empty setting", {}, "device"],
    ["an empty device", { ...settings, device: "" }, "device"],
    ["an empty scene", { ...settings, scene: "" }, "scene"],
    ["preset 90", { ...settings, preset: 90 }, "preset"],
    ["a preset with no camera", { ...settings, camera: undefined }, "preset"],
    ["a cover time below 0 s", { ...settings, coverSeconds: -1 }, "coverSeconds"],
    ["a cover time above 10 s", { ...settings, coverSeconds: 11 }, "coverSeconds"],
  ])("rejects %s and names the field", (_case, invalid, field) => {
    expect(parseStreamViewSettings(invalid)).toMatchObject({
      ok: false,
      error: { kind: "invalid-settings", message: expect.stringContaining(field) },
    });
  });
});
