import { describe, expect, it } from "bun:test";
import { parseMuteGroupSettings } from "../../src/actions/mute-group-settings";

const settings = { device: "X32", group: 1, mode: "mute" } as const;

describe("parseMuteGroupSettings", () => {
  it.each([
    settings,
    { ...settings, group: 6 },
    { ...settings, mode: "unmute" },
    { ...settings, mode: "toggle" },
  ])("accepts %j", (valid) => {
    expect(parseMuteGroupSettings(valid)).toMatchObject({ ok: true, settings: valid });
  });

  it.each([
    ["an empty setting", {}, "device"],
    ["an empty device", { ...settings, device: "" }, "device"],
    ["group 0", { ...settings, group: 0 }, "group"],
    ["group 7", { ...settings, group: 7 }, "group"],
    ["a group between two groups", { ...settings, group: 1.5 }, "group"],
    ["a group as text", { ...settings, group: "1" }, "group"],
    ["an unknown mode", { ...settings, mode: "solo" }, "mode"],
  ])("rejects %s and names the field", (_case, invalid, field) => {
    expect(parseMuteGroupSettings(invalid)).toMatchObject({
      ok: false,
      error: { kind: "invalid-settings", message: expect.stringContaining(field) },
    });
  });

  it.each([null, undefined, "X32"])("rejects %p", (invalid) => {
    expect(parseMuteGroupSettings(invalid).ok).toBe(false);
  });
});
