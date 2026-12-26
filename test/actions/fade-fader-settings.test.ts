import { describe, expect, it } from "bun:test";
import { parseFadeFaderSettings } from "../../src/actions/fade-fader-settings";

const settings = { device: "X32", strip: "/auxin/05", levelDb: 0, durationSeconds: 3 };

describe("parseFadeFaderSettings", () => {
  it.each([
    settings,
    { ...settings, strip: "/main/st" },
    { ...settings, levelDb: -90 },
    { ...settings, levelDb: 10 },
    { ...settings, levelDb: -7.5 },
    { ...settings, durationSeconds: 0 },
    { ...settings, durationSeconds: 60 },
    { ...settings, durationSeconds: 1.5 },
  ])("accepts %j", (valid) => {
    expect(parseFadeFaderSettings(valid)).toEqual({ ok: true, settings: valid });
  });

  it.each([
    ["an empty setting", {}, "device"],
    ["an empty device", { ...settings, device: "" }, "device"],
    ["channel 33", { ...settings, strip: "/ch/33" }, "strip"],
    ["a level below -90 dB", { ...settings, levelDb: -90.5 }, "levelDb"],
    ["a level above 10 dB", { ...settings, levelDb: 10.5 }, "levelDb"],
    ["a level as text", { ...settings, levelDb: "0" }, "levelDb"],
    ["a duration below 0 s", { ...settings, durationSeconds: -1 }, "durationSeconds"],
    ["a duration above 60 s", { ...settings, durationSeconds: 61 }, "durationSeconds"],
  ])("rejects %s and names the field", (_case, invalid, field) => {
    expect(parseFadeFaderSettings(invalid)).toMatchObject({
      ok: false,
      error: { kind: "invalid-settings", message: expect.stringContaining(field) },
    });
  });
});
