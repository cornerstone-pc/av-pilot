import { describe, expect, it } from "bun:test";
import { parseMicStateSettings, type MicStateSettings } from "../../src/actions/mic-state-settings";

const settings: MicStateSettings = {
  device: "X32",
  groups: ["unmute", "mute", "mute", "mute", "keep", "keep"],
};

describe("parseMicStateSettings", () => {
  it("accepts one choice per group", () => {
    expect(parseMicStateSettings(settings)).toEqual({ ok: true, settings });
  });

  it("keeps each group when the step has no saved choices", () => {
    expect(parseMicStateSettings({ device: "X32" })).toEqual({
      ok: true,
      settings: { device: "X32", groups: ["keep", "keep", "keep", "keep", "keep", "keep"] },
    });
  });

  it.each([
    ["an empty setting", {}, "device"],
    ["an empty device", { ...settings, device: "" }, "device"],
    ["five groups", { ...settings, groups: settings.groups.slice(1) }, "groups"],
    ["seven groups", { ...settings, groups: [...settings.groups, "keep"] }, "groups"],
    ["a toggle", { ...settings, groups: ["toggle", ...settings.groups.slice(1)] }, "groups"],
  ])("rejects %s and names the field", (_case, invalid, field) => {
    expect(parseMicStateSettings(invalid)).toMatchObject({
      ok: false,
      error: { kind: "invalid-settings", message: expect.stringContaining(field) },
    });
  });
});
