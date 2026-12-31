import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import {
  createPlayAtTimestampKeys,
  type PlayAtTimestampFailure,
} from "../../src/actions/play-at-timestamp-keys";
import type { PlayAtTimestampSettings } from "../../src/actions/play-at-timestamp-settings";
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
const thirdSong = {
  uri: "spotify:track:OfferingSong0000000003",
  name: "Offering Song 3",
  durationMs: 200_000,
};
const podcastEpisode = {
  uri: "spotify:episode:OfferingTalk0000000001",
  name: "Offering Talk 1",
  durationMs: 900_000,
};
const settings = {
  device: "Spotify",
  playlistUri,
  trackUri: secondSong.uri,
  positionMs: 75_000,
};
const randomSettings: PlayAtTimestampSettings = {
  device: "Spotify",
  playlistUri,
  songChoice: "random-song",
  startTimesMs: { [secondSong.uri]: 45_000 },
};
const boothMac = { id: "booth-mac", name: "Booth Mac", isActive: true };
const lobbyMac = { id: "lobby-mac", name: "Lobby Mac", isActive: false };

type PressOptions = {
  clients?: ReturnType<typeof createSpotifyClients>;
  random?: () => number;
};

describe("createPlayAtTimestampKeys", () => {
  let server: Awaited<ReturnType<typeof startSpotifyServer>>;
  let spotify: ReturnType<typeof openSpotifyClients>;
  let failures: PlayAtTimestampFailure[];
  let signedOutReports: number;

  async function press(
    keySettings: unknown,
    { clients = spotify.clients, random }: PressOptions = {},
  ): Promise<("ok" | "alert")[]> {
    const key = recordCameraKey();
    const keys = createPlayAtTimestampKeys({
      clients,
      random,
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
      playlists: [
        { id: "OfferingPlaylist000001", name: "Offering", tracks: [firstSong, secondSong] },
      ],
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

  describe("with a random song", () => {
    const offering = "OfferingPlaylist000001";

    beforeEach(async () => {
      server.setPlaylistTracks(offering, [firstSong, secondSong, thirdSong]);
      await spotify.signIn();
    });

    it.each([
      [0, firstSong.uri, 0],
      [0.5, secondSong.uri, 45_000],
      [0.999, thirdSong.uri, 0],
    ])("picks with %d the song %s at %d ms", async (picked, uri, positionMs) => {
      expect(await press(randomSettings, { random: () => picked })).toEqual(["ok"]);

      expect(playRequests()).toEqual([
        {
          url: "/v1/me/player/play",
          body: { context_uri: playlistUri, offset: { uri }, position_ms: positionMs },
        },
      ]);
      expect(failures).toEqual([]);
    });

    it("plays on the chosen playback device", async () => {
      expect(await press({ ...randomSettings, playbackDeviceId: "lobby-mac" })).toEqual(["ok"]);

      expect(playRequests()).toMatchObject([{ url: "/v1/me/player/play?device_id=lobby-mac" }]);
    });

    it("reads the playlist at each press", async () => {
      server.setPlaylistTracks(offering, [firstSong]);
      await press(randomSettings, { random: () => 0.999 });
      server.setPlaylistTracks(offering, [firstSong, thirdSong]);
      await press(randomSettings, { random: () => 0.999 });

      expect(playRequests().map(({ body }) => body.offset.uri)).toEqual([
        firstSong.uri,
        thirdSong.uri,
      ]);
    });

    it("never picks a podcast episode", async () => {
      server.setPlaylistTracks(offering, [firstSong, podcastEpisode]);

      expect(await press(randomSettings, { random: () => 0.999 })).toEqual(["ok"]);

      expect(server.playback()?.track).toEqual(firstSong);
    });

    it("shows the alert when the playlist has no song", async () => {
      server.setPlaylistTracks(offering, [podcastEpisode]);

      expect(await press(randomSettings)).toEqual(["alert"]);

      expect(failures).toEqual([{ error: { kind: "no-songs" }, settings: randomSettings }]);
      expect(playRequests()).toEqual([]);
    });

    it("shows the alert when Spotify does not know the playlist", async () => {
      const other = { ...randomSettings, playlistUri: "spotify:playlist:RemovedPlaylist0000001" };

      expect(await press(other)).toEqual(["alert"]);

      expect(failures).toMatchObject([{ error: { kind: "not-found" } }]);
    });

    it("reports a sign-in that ended", async () => {
      server.reset();

      expect(await press(randomSettings)).toEqual(["alert"]);

      expect(failures).toMatchObject([{ error: { kind: "sign-in-ended" } }]);
      expect(signedOutReports).toBe(1);
    });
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
    const device = { kind: "spotify", name: "Spotify", clientId: "booth-client" } as const;
    spotify.clients.setProfiles([device, { ...device, name: "Youth Spotify" }]);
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

    expect(await press(settings, { clients })).toEqual(["alert"]);

    expect(failures).toEqual([
      { error: { kind: "failed", reason: "Error: No settings" }, settings },
    ]);
  });
});
