import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { createPlayPauseKeys, type PlayPauseFailure } from "../../src/actions/play-pause-keys";
import type { PlayPauseSettings } from "../../src/actions/play-pause-settings";
import { createSpotifyClients } from "../../src/config/spotify-clients";
import { createSpotifyClient } from "../../src/devices/spotify";
import { recordCameraKey } from "../fakes/camera-key";
import { openSpotifyClients } from "../fakes/spotify-clients";
import { startSpotifyServer } from "../fakes/spotify-server";

const song = {
  contextUri: "spotify:playlist:OfferingPlaylist000001",
  track: {
    uri: "spotify:track:OfferingSong0000000002",
    name: "Offering Song 2",
    durationMs: 180_000,
  },
  positionMs: 42_000,
};
const playing = { ...song, isPlaying: true };
const paused = { ...song, isPlaying: false };
const readRequest = "GET /v1/me/player";
const playRequest = "PUT /v1/me/player/play";
const pauseRequest = "PUT /v1/me/player/pause";
const play: PlayPauseSettings = { device: "Spotify", mode: "play" };
const pause: PlayPauseSettings = { device: "Spotify", mode: "pause" };
const toggle: PlayPauseSettings = { device: "Spotify", mode: "toggle" };

describe("createPlayPauseKeys", () => {
  let server: Awaited<ReturnType<typeof startSpotifyServer>>;
  let spotify: ReturnType<typeof openSpotifyClients>;
  let failures: PlayPauseFailure[];
  let signedOutReports: number;

  async function press(
    keySettings: unknown,
    clients = spotify.clients,
  ): Promise<("ok" | "alert")[]> {
    const key = recordCameraKey();
    const keys = createPlayPauseKeys({
      clients,
      reportFailure: (failure) => failures.push(failure),
      reportSignedOut() {
        signedOutReports += 1;
      },
    });
    await keys.press(key.port, keySettings);
    return key.marks();
  }

  function playerRequests(): string[] {
    return server
      .requests()
      .filter(({ url }) => url.startsWith("/v1/"))
      .map(({ method, url, body }) => `${method} ${url} ${body}`.trimEnd());
  }

  beforeEach(async () => {
    failures = [];
    signedOutReports = 0;
    server = await startSpotifyServer();
    spotify = openSpotifyClients(server.url);
  });

  afterEach(async () => {
    await server.stop();
  });

  it.each([
    ["pauses the playback", pause, playing, [pauseRequest], paused],
    ["resumes the playback with no body", play, paused, [playRequest], playing],
    ["pauses a toggle that plays", toggle, playing, [readRequest, pauseRequest], paused],
    ["resumes a toggle that is paused", toggle, paused, [readRequest, playRequest], playing],
  ])("%s and keeps the track and the position", async (_case, settings, before, sent, after) => {
    await spotify.signIn();
    server.setPlayback(before);

    expect(await press(settings)).toEqual(["ok"]);

    expect(playerRequests()).toEqual(sent);
    expect(server.playback()).toEqual(after);
    expect(failures).toEqual([]);
  });

  it.each([
    ["a pause with nothing in playback", pause, null],
    ["a pause of a paused playback", pause, paused],
    ["a play of a playback that plays", play, playing],
  ])("shows the OK mark after %s", async (_case, settings, playback) => {
    await spotify.signIn();
    server.setPlayback(playback);

    expect(await press(settings)).toEqual(["ok"]);

    expect(server.playback()).toEqual(playback);
    expect(failures).toEqual([]);
  });

  it("shows the OK mark after a pause with no active device", async () => {
    await spotify.signIn();
    server.setConditions({ devices: [] });

    expect(await press(pause)).toEqual(["ok"]);

    expect(playerRequests()).toEqual([pauseRequest]);
    expect(failures).toEqual([]);
  });

  it.each([play, toggle])("alerts when %j has nothing to resume", async (settings) => {
    await spotify.signIn();

    expect(await press(settings)).toEqual(["alert"]);

    expect(failures).toEqual([{ error: { kind: "forbidden", reason: "UNKNOWN" }, settings }]);
  });

  it.each([play, toggle])("alerts when %j has no active device", async (settings) => {
    await spotify.signIn();
    server.setConditions({ devices: [] });

    expect(await press(settings)).toEqual(["alert"]);

    expect(failures).toEqual([{ error: { kind: "no-active-device" }, settings }]);
    expect(signedOutReports).toBe(0);
  });

  it.each([play, pause, toggle])(
    "alerts for %j on an account without Premium",
    async (settings) => {
      await spotify.signIn();
      server.setConditions({ isPremium: false });

      expect(await press(settings)).toEqual(["alert"]);

      expect(failures).toEqual([
        { error: { kind: "forbidden", reason: "PREMIUM_REQUIRED" }, settings },
      ]);
    },
  );

  it("sends no command when the toggle cannot read the playback", async () => {
    await spotify.signIn();
    server.setConditions({ retryAfterSeconds: 7 });

    expect(await press(toggle)).toEqual(["alert"]);

    expect(playerRequests()).toEqual([readRequest]);
    expect(failures).toEqual([
      { error: { kind: "rate-limit", retryAfterSeconds: 7 }, settings: toggle },
    ]);
  });

  it.each([play, pause, toggle])("reports the missing sign-in for %j", async (settings) => {
    expect(await press(settings)).toEqual(["alert"]);

    expect(failures).toEqual([{ error: { kind: "not-signed-in" }, settings }]);
    expect(signedOutReports).toBe(1);
    expect(server.requests()).toEqual([]);
  });

  it("reports a sign-in that ended", async () => {
    await spotify.signIn();
    server.reset();

    expect(await press(pause)).toEqual(["alert"]);

    expect(failures).toEqual([{ error: { kind: "sign-in-ended" }, settings: pause }]);
    expect(signedOutReports).toBe(1);
  });

  it.each<[string, object, PlayPauseFailure["error"]["kind"]]>([
    ["no settings", {}, "invalid-settings"],
    ["a device with no profile", { ...pause, device: "Lobby" }, "unknown-device"],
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

    expect(await press(pause, clients)).toEqual(["alert"]);

    expect(failures).toEqual([
      { error: { kind: "failed", reason: "Error: No settings" }, settings: pause },
    ]);
  });
});
