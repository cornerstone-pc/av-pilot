import { describe, expect, it } from "bun:test";
import {
  formatStartTime,
  linkOf,
  parseSongStartTime,
  parseStartTime,
  parseTrackLink,
} from "../../src/panel/playback-fields";

const playlistId = "OfferingPlaylist000001";
const trackId = "OfferingSong0000000002";
const playlistUri = `spotify:playlist:${playlistId}`;
const trackUri = `spotify:track:${trackId}`;

describe("parseTrackLink", () => {
  it.each([
    `https://open.spotify.com/track/${trackId}`,
    `https://open.spotify.com/track/${trackId}?si=abc&pt=1`,
    `https://open.spotify.com/intl-de/track/${trackId}?si=abc`,
    ` ${trackUri} `,
  ])("reads a track from %j", (text) => {
    expect(parseTrackLink(text)).toBe(trackUri);
  });

  it.each([
    "",
    "Offering",
    trackId,
    playlistUri,
    `https://open.spotify.com/playlist/${playlistId}`,
    `https://open.spotify.com/album/${trackId}`,
    `https://open.spotify.com/track/${trackId.slice(1)}`,
    `https://open.spotify.com/track/${trackId}/other`,
    `https://example.com/track/${trackId}`,
    `http://open.spotify.com/track/${trackId}`,
    `${trackUri}?si=abc`,
  ])("rejects the text %j", (text) => {
    expect(parseTrackLink(text)).toBeUndefined();
  });
});

describe("linkOf", () => {
  it("shows a track as a link", () => {
    expect(linkOf(trackUri)).toBe(`https://open.spotify.com/track/${trackId}`);
  });
});

describe("parseStartTime", () => {
  it.each([
    ["", 0],
    [" ", 0],
    ["0:00", 0],
    ["1:15", 75_000],
    ["01:15", 75_000],
    ["12:05", 725_000],
    ["99:59", 5_999_000],
  ])("reads %j", (text, positionMs) => {
    expect(parseStartTime(text)).toBe(positionMs);
  });

  it.each(["75", "1:5", "1:60", ":15", "1:15.5", "-1:15", "100:00", "0:01:15", "abc"])(
    "rejects %j",
    (text) => {
      expect(parseStartTime(text)).toBeUndefined();
    },
  );
});

describe("parseSongStartTime", () => {
  it.each([
    ["", 180_000, 0],
    ["", 0, 0],
    ["0:45", 180_000, 45_000],
    ["2:59", 180_000, 179_000],
  ])("reads %j for a song of %d ms", (text, durationMs, positionMs) => {
    expect(parseSongStartTime(text, durationMs)).toEqual({ ok: true, positionMs });
  });

  it.each([
    ["3:00", "Type a start time before the end of the song at 3:00."],
    ["9:59", "Type a start time before the end of the song at 3:00."],
    ["1:75", "Type a start time such as 1:15, or leave it empty."],
  ])("rejects %j for a song of 3:00", (text, message) => {
    expect(parseSongStartTime(text, 180_000)).toEqual({ ok: false, message });
  });
});

describe("formatStartTime", () => {
  it.each([
    [0, ""],
    [5000, "0:05"],
    [75_000, "1:15"],
    [725_000, "12:05"],
  ])("shows %d ms", (positionMs, text) => {
    expect(formatStartTime(positionMs)).toBe(text);
  });
});
