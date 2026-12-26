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

const randomSettings: PlayAtTimestampSettings = {
  device: "Spotify",
  playlistUri: settings.playlistUri,
  songChoice: "random-song",
  startTimesMs: { "spotify:track:OfferingSong0000000002": 45_000 },
};

describe("parsePlayAtTimestampSettings", () => {
  it.each<PlayAtTimestampSettings>([
    settings,
    { ...settings, positionMs: 0 },
    { ...settings, playbackDeviceId: "booth-mac" },
    { ...settings, songChoice: "one-song" },
    randomSettings,
    { ...randomSettings, startTimesMs: {} },
    { ...randomSettings, playbackDeviceId: "booth-mac" },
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
    ["an unknown song choice", { ...settings, songChoice: "shuffle" }, "songChoice"],
    ["one song with no track", { ...randomSettings, songChoice: "one-song" }, "trackUri"],
    [
      "a random song with no start times",
      { ...randomSettings, startTimesMs: undefined },
      "startTimesMs",
    ],
    [
      "a start time of a playlist",
      { ...randomSettings, startTimesMs: { [settings.playlistUri]: 45_000 } },
      "startTimesMs",
    ],
    [
      "a negative start time",
      { ...randomSettings, startTimesMs: { "spotify:track:OfferingSong0000000002": -1 } },
      "startTimesMs",
    ],
  ])("rejects %s and names the field", (_case, invalid, field) => {
    expect(parsePlayAtTimestampSettings(invalid)).toMatchObject({
      ok: false,
      error: { kind: "invalid-settings", message: expect.stringContaining(field) },
    });
  });
});
