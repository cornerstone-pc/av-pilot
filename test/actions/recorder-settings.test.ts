import { describe, expect, it } from "bun:test";
import { parseRecorderSettings, type RecorderSettings } from "../../src/actions/recorder-settings";

describe("parseRecorderSettings", () => {
  it.each<RecorderSettings>([
    { device: "X32", mode: "record" },
    { device: "X32", mode: "stop" },
    { device: "X32", mode: "toggle" },
  ])("accepts %j", (valid) => {
    expect(parseRecorderSettings(valid)).toEqual({ ok: true, settings: valid });
  });

  it.each([
    ["an empty setting", {}, "device"],
    ["an empty device", { device: "", mode: "record" }, "device"],
    ["no mode", { device: "X32" }, "mode"],
    ["an unknown mode", { device: "X32", mode: "pause" }, "mode"],
  ])("rejects %s and names the field", (_case, invalid, field) => {
    expect(parseRecorderSettings(invalid)).toMatchObject({
      ok: false,
      error: { kind: "invalid-settings", message: expect.stringContaining(field) },
    });
  });
});
