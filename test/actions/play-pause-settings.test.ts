import { describe, expect, it } from "bun:test";
import {
  parsePlayPauseSettings,
  type PlayPauseSettings,
} from "../../src/actions/play-pause-settings";

describe("parsePlayPauseSettings", () => {
  it.each<PlayPauseSettings>([
    { device: "Spotify", mode: "play" },
    { device: "Spotify", mode: "pause" },
    { device: "Spotify", mode: "toggle" },
  ])("accepts %j", (valid) => {
    expect(parsePlayPauseSettings(valid)).toEqual({ ok: true, settings: valid });
  });

  it.each([
    ["an empty setting", {}, "device"],
    ["an empty device", { device: "", mode: "play" }, "device"],
    ["no mode", { device: "Spotify" }, "mode"],
    ["an unknown mode", { device: "Spotify", mode: "stop" }, "mode"],
  ])("rejects %s and names the field", (_case, invalid, field) => {
    expect(parsePlayPauseSettings(invalid)).toMatchObject({
      ok: false,
      error: { kind: "invalid-settings", message: expect.stringContaining(field) },
    });
  });
});
