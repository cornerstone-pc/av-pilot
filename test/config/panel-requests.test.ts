import { describe, expect, it } from "bun:test";
import { readPanelRequest } from "../../src/config/panel-requests";

const mixer = { kind: "x32", name: "X32", host: "192.0.2.20", port: 10023 };

describe("readPanelRequest", () => {
  it.each([
    { event: "readSpotifyStatus" },
    { event: "signInSpotify", device: "Spotify" },
    { event: "signOutSpotify", device: "Spotify" },
    { event: "readSpotifyPlaybackDevices", device: "Spotify" },
    { event: "readSpotifyPlaylists", device: "Spotify" },
    { event: "readSpotifyPlaylistSongs", device: "Spotify", playlistUri: "spotify:playlist:1" },
    { event: "readObsScenes", device: "OBS" },
    { event: "testConnection", device: "X32" },
    { event: "saveDevices", devices: [mixer] },
  ])("reads the request %j", (payload) => {
    expect<unknown>(readPanelRequest(payload)).toEqual(payload);
  });

  it.each([
    { event: "saveDevices" },
    { event: "saveDevices", devices: "X32" },
    { event: "saveDevices", devices: [{ ...mixer, kind: "projector" }] },
  ])("keeps the bad save message %j for the error reply", (payload) => {
    expect<unknown>(readPanelRequest(payload)).toEqual(payload);
  });

  it.each([
    [{ event: "readSomethingNew", device: "x" }, "readSomethingNew"],
    [{ event: "other", devices: [mixer] }, "other"],
    [{ event: "testConnection" }, "testConnection"],
    [{ event: 1 }, undefined],
    [{ devices: [mixer] }, undefined],
    [{}, undefined],
    ["saveDevices", undefined],
    [null, undefined],
  ])("does not know the request %j", (payload, sentEvent) => {
    expect(readPanelRequest(payload)).toEqual({ event: "unknown", sentEvent });
  });
});
