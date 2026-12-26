import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import {
  createPlayAtTimestampKeys,
  type PlayAtTimestampFailure,
} from "../../src/actions/play-at-timestamp-keys";
import { createSpotifyClients } from "../../src/config/spotify-clients";
import { createSpotifyClient } from "../../src/devices/spotify";
import { recordCameraKey } from "../fakes/camera-key";
import { openSpotifyClients } from "../fakes/spotify-clients";
import { startSpotifyServer } from "../fakes/spotify-server";

const playlistUri = "spotify:playlist:OfferingPlaylist000001";
const firstSong = {
  uri: "spotify:track:OfferingSong0000000001",
  name: "Offering Song 1",
  durationMs: 240_000,
};
const secondSong = {
  uri: "spotify:track:OfferingSong0000000002",
  name: "Offering Song 2",
  durationMs: 180_000,
};
const settings = {
  device: "Spotify",
  playlistUri,
  trackUri: secondSong.uri,
  positionMs: 75_000,
};
const boothMac = { id: "booth-mac", name: "Booth Mac", isActive: true };
const lobbyMac = { id: "lobby-mac", name: "Lobby Mac", isActive: false };

describe("createPlayAtTimestampKeys", () => {
  let server: Awaited<ReturnType<typeof startSpotifyServer>>;
  let spotify: ReturnType<typeof openSpotifyClients>;
  let failures: PlayAtTimestampFailure[];
  let signedOutReports: number;

  async function press(
    keySettings: unknown,
    clients = spotify.clients,
  ): Promise<("ok" | "alert")[]> {
    const key = recordCameraKey();
    const keys = createPlayAtTimestampKeys({
      clients,
      reportFailure: (failure) => failures.push(failure),
      reportSignedOut() {
        signedOutReports += 1;
      },
    });
    await keys.press(key.port, keySettings);
    return key.marks();
  }

  function playRequests() {
    return server
      .requests()
      .filter(({ method }) => method === "PUT")
      .map(({ url, body }) => ({ url, body: JSON.parse(body) }));
  }

  beforeEach(async () => {
    failures = [];
    signedOutReports = 0;
    server = await startSpotifyServer({
      playlists: [{ id: "OfferingPlaylist000001", tracks: [firstSong, secondSong] }],
      conditions: { devices: [boothMac, lobbyMac] },
    });
    spotify = openSpotifyClients(server.url);
  });

  afterEach(async () => {
    await server.stop();
  });

  it.each([75_000, 0])("plays the track of the playlist at %d ms", async (positionMs) => {
    await spotify.signIn();

    expect(await press({ ...settings, positionMs })).toEqual(["ok"]);

    expect(playRequests()).toEqual([
      {
        url: "/v1/me/player/play",
        body: {
          context_uri: playlistUri,
          offset: { uri: secondSong.uri },
          position_ms: positionMs,
        },
      },
    ]);
    expect(server.playback()).toEqual({
      contextUri: playlistUri,
      track: secondSong,
      positionMs,
      isPlaying: true,
    });
    expect(failures).toEqual([]);
  });

  it("plays on the chosen playback device", async () => {
    await spotify.signIn();

    expect(await press({ ...settings, playbackDeviceId: "lobby-mac" })).toEqual(["ok"]);

    expect(playRequests()).toMatchObject([{ url: "/v1/me/player/play?device_id=lobby-mac" }]);
  });

  it.each([
    ["no active device", { devices: [lobbyMac] }, { kind: "no-active-device" }],
    [
      "an account without Premium",
      { isPremium: false },
      { kind: "forbidden", reason: "PREMIUM_REQUIRED" },
    ],
  ])("shows the alert and reports the reason with %s", async (_case, changes, error) => {
    await spotify.signIn();
    server.setConditions(changes);

    expect(await press(settings)).toEqual(["alert"]);

    expect(failures).toMatchObject([{ error, settings }]);
    expect(signedOutReports).toBe(0);
    expect(server.playback()).toBeNull();
  });

  it("reports the missing sign-in and sends no request", async () => {
    expect(await press(settings)).toEqual(["alert"]);

    expect(failures).toEqual([{ error: { kind: "not-signed-in" }, settings }]);
    expect(signedOutReports).toBe(1);
    expect(server.requests()).toEqual([]);
  });

  it("reports a sign-in that ended", async () => {
    await spotify.signIn();
    server.reset();

    expect(await press(settings)).toEqual(["alert"]);

    expect(failures).toEqual([{ error: { kind: "sign-in-ended" }, settings }]);
    expect(signedOutReports).toBe(1);
  });

  it.each<[string, object, PlayAtTimestampFailure["error"]["kind"]]>([
    ["no settings", {}, "invalid-settings"],
    ["a device with no profile", { ...settings, device: "Lobby" }, "unknown-device"],
  ])("shows the alert and sends nothing with %s", async (_case, invalid, kind) => {
    expect(await press(invalid)).toEqual(["alert"]);

    expect(failures.map(({ error }) => error.kind)).toEqual([kind]);
    expect(server.requests()).toEqual([]);
  });

  it("shows the alert when the stored tokens cannot be read", async () => {
    const clients = createSpotifyClients(({ clientId }) =>
      createSpotifyClient({
        clientId,
        tokenStore: {
          read: () => Promise.reject(new Error("No settings")),
          write: async () => {},
        },
      }),
    );
    clients.setProfiles([{ kind: "spotify", name: "Spotify", clientId: "booth-client" }]);

    expect(await press(settings, clients)).toEqual(["alert"]);

    expect(failures).toEqual([
      { error: { kind: "failed", reason: "Error: No settings" }, settings },
    ]);
  });
});
