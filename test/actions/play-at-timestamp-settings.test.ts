import { describe, expect, it } from "bun:test";
import {
  parsePlayAtTimestampSettings,
  type PlayAtTimestampSettings,
} from "../../src/actions/play-at-timestamp-settings";

const settings: PlayAtTimestampSettings = {
  device: "Spotify",
  playlistUri: "spotify:playlist:OfferingPlaylist000001",
  trackUri: "spotify:track:OfferingSong0000000002",
  positionMs: 75_000,
};

describe("parsePlayAtTimestampSettings", () => {
  it.each<PlayAtTimestampSettings>([
    settings,
    { ...settings, positionMs: 0 },
    { ...settings, playbackDeviceId: "booth-mac" },
  ])("accepts %j", (valid) => {
    expect(parsePlayAtTimestampSettings(valid)).toEqual({ ok: true, settings: valid });
  });

  it.each([
    ["an empty setting", {}, "device"],
    ["an empty device", { ...settings, device: "" }, "device"],
    ["a track as the playlist", { ...settings, playlistUri: settings.trackUri }, "playlistUri"],
    ["a link as the track", { ...settings, trackUri: "https://open.spotify.com/" }, "trackUri"],
    ["no track", { ...settings, trackUri: undefined }, "trackUri"],
    ["a negative position", { ...settings, positionMs: -1 }, "positionMs"],
    ["a fraction of a millisecond", { ...settings, positionMs: 0.5 }, "positionMs"],
    ["an empty playback device", { ...settings, playbackDeviceId: "" }, "playbackDeviceId"],
  ])("rejects %s and names the field", (_case, invalid, field) => {
    expect(parsePlayAtTimestampSettings(invalid)).toMatchObject({
      ok: false,
      error: { kind: "invalid-settings", message: expect.stringContaining(field) },
    });
  });
});
