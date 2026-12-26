import { describe, expect, it } from "bun:test";
import { parseMuteChannelSettings } from "../../src/actions/mute-channel-settings";

const settings = { device: "X32", strip: "/auxin/05", mode: "mute" } as const;

describe("parseMuteChannelSettings", () => {
  it.each([
    settings,
    { ...settings, strip: "/ch/32" },
    { ...settings, strip: "/bus/16" },
    { ...settings, strip: "/main/st" },
    { ...settings, mode: "unmute" },
    { ...settings, mode: "toggle" },
  ])("accepts %j", (valid) => {
    expect(parseMuteChannelSettings(valid)).toMatchObject({ ok: true, settings: valid });
  });

  it.each([
    ["an empty setting", {}, "device"],
    ["an empty device", { ...settings, device: "" }, "device"],
    ["channel 33", { ...settings, strip: "/ch/33" }, "strip"],
    ["an FX return", { ...settings, strip: "/fxrtn/01" }, "strip"],
    ["Main Mono", { ...settings, strip: "/main/m" }, "strip"],
    ["a strip as a number", { ...settings, strip: 5 }, "strip"],
    ["an unknown mode", { ...settings, mode: "solo" }, "mode"],
  ])("rejects %s and names the field", (_case, invalid, field) => {
    expect(parseMuteChannelSettings(invalid)).toMatchObject({
      ok: false,
      error: { kind: "invalid-settings", message: expect.stringContaining(field) },
    });
  });
});
