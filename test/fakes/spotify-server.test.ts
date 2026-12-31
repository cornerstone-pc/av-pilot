import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { startSpotifyServer } from "./spotify-server";

type Server = Awaited<ReturnType<typeof startSpotifyServer>>;

const clientId = "booth-client";
const redirectUri = "http://127.0.0.1:9/callback";
const scope = "user-modify-playback-state user-read-playback-state";
const offering = "spotify:playlist:offering";
const firstSong = { uri: "spotify:track:first", name: "First Song", durationMs: 240_000 };
const secondSong = { uri: "spotify:track:second", name: "Second Song", durationMs: 180_000 };
const boothMac = { id: "booth-mac", name: "Booth Mac", isActive: true };
const lobbyMac = { id: "lobby-mac", name: "Lobby Mac", isActive: false };
const noActiveDevice = {
  error: { status: 404, message: expect.any(String), reason: "NO_ACTIVE_DEVICE" },
};
const premiumRequired = {
  error: { status: 403, message: expect.any(String), reason: "PREMIUM_REQUIRED" },
};
const restrictionViolated = {
  error: { status: 403, message: expect.any(String), reason: "UNKNOWN" },
};
const accessTokenExpired = { error: { status: 401, message: "The access token expired" } };

const grantSchema = z.object({ access_token: z.string(), refresh_token: z.string() });

function challengeOf(verifier: string): string {
  return createHash("sha256").update(verifier).digest("base64url");
}

describe("startSpotifyServer", () => {
  let server: Server;
  let clockMs: number;
  let verifier: string;

  async function authorize(changes: Record<string, string> = {}): Promise<Response> {
    const query = new URLSearchParams({
      client_id: clientId,
      response_type: "code",
      redirect_uri: redirectUri,
      code_challenge_method: "S256",
      code_challenge: challengeOf(verifier),
      state: "state-1",
      scope,
      ...changes,
    });
    return await fetch(`${server.url}/authorize?${query.toString()}`, { redirect: "manual" });
  }

  function redirectQuery(response: Response): Record<string, string> {
    const location = new URL(response.headers.get("location") ?? "");
    expect(`${location.origin}${location.pathname}`).toBe(redirectUri);
    return Object.fromEntries(location.searchParams);
  }

  async function requestToken(form: Record<string, string>): Promise<Response> {
    return await fetch(`${server.url}/api/token`, {
      method: "POST",
      body: new URLSearchParams(form),
    });
  }

  async function exchangeCode(changes: Record<string, string> = {}): Promise<Response> {
    const { code = "" } = redirectQuery(await authorize());
    return await requestToken({
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri,
      client_id: clientId,
      code_verifier: verifier,
      ...changes,
    });
  }

  async function connect(): Promise<z.infer<typeof grantSchema>> {
    return grantSchema.parse(await (await exchangeCode()).json());
  }

  async function refresh(refreshToken: string): Promise<Response> {
    return await requestToken({
      grant_type: "refresh_token",
      refresh_token: refreshToken,
      client_id: clientId,
    });
  }

  async function callApi(
    token: string,
    method: string,
    path: string,
    body?: object,
  ): Promise<Response> {
    return await fetch(`${server.url}/v1${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}` },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  }

  beforeEach(async () => {
    clockMs = 0;
    verifier = randomBytes(48).toString("base64url");
    server = await startSpotifyServer({
      now: () => clockMs,
      playlists: [
        { id: "offering", name: "Offering", tracks: [firstSong, secondSong] },
        { id: "greeting", name: "Greeting", tracks: [] },
      ],
      conditions: { devices: [boothMac, lobbyMac] },
    });
  });

  afterEach(async () => {
    await server.stop();
  });

  describe("accounts", () => {
    it("gives a token for the full PKCE exchange", async () => {
      const approval = await authorize();
      expect(approval.status).toBe(302);
      expect(redirectQuery(approval)).toEqual({ code: expect.any(String), state: "state-1" });

      const response = await exchangeCode();
      expect(response.status).toBe(200);
      const grant = await response.json();
      expect(grant).toEqual({
        access_token: expect.any(String),
        token_type: "Bearer",
        expires_in: 3600,
        refresh_token: expect.any(String),
        scope,
      });

      const { access_token } = grantSchema.parse(grant);
      expect(server.grantedScope(access_token)).toBe(scope);
      expect(server.grantedScope("other")).toBeUndefined();
      expect((await callApi(access_token, "GET", "/me/player")).status).toBe(200);
    });

    it.each([
      ["code_verifier", "wrong"],
      ["code", "wrong"],
      ["redirect_uri", "http://127.0.0.1:9/other"],
      ["client_id", "other-client"],
    ])("refuses a wrong %s", async (field, value) => {
      const response = await exchangeCode({ [field]: value });

      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: "invalid_grant" });
    });

    it("accepts a code only once", async () => {
      const { code = "" } = redirectQuery(await authorize());
      const form = {
        grant_type: "authorization_code",
        code,
        redirect_uri: redirectUri,
        client_id: clientId,
        code_verifier: verifier,
      };

      expect((await requestToken(form)).status).toBe(200);
      expect((await requestToken(form)).status).toBe(400);
    });

    it("redirects with access_denied when the user refuses", async () => {
      server.setConditions({ isAuthorizationApproved: false });

      expect(redirectQuery(await authorize())).toEqual({
        error: "access_denied",
        state: "state-1",
      });
    });

    it("refuses an authorization without an S256 challenge", async () => {
      expect((await authorize({ code_challenge_method: "plain" })).status).toBe(400);
    });

    it("refuses an unknown grant type", async () => {
      const response = await requestToken({ grant_type: "password" });

      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: "unsupported_grant_type" });
    });

    it("gives another access token for a refresh and keeps the refresh token", async () => {
      const grant = await connect();

      const response = await refresh(grant.refresh_token);
      expect(response.status).toBe(200);
      const refreshed = z
        .strictObject({
          access_token: z.string(),
          token_type: z.literal("Bearer"),
          expires_in: z.literal(3600),
          scope: z.literal(scope),
        })
        .parse(await response.json());

      expect(refreshed.access_token).not.toBe(grant.access_token);
      expect((await callApi(refreshed.access_token, "GET", "/me/player")).status).toBe(200);
      expect((await refresh(grant.refresh_token)).status).toBe(200);
    });

    it("rotates the refresh token and stops the old one", async () => {
      const grant = await connect();
      server.setConditions({ rotatesRefreshTokens: true });

      const rotated = grantSchema.parse(await (await refresh(grant.refresh_token)).json());

      expect(rotated.refresh_token).not.toBe(grant.refresh_token);
      expect((await refresh(grant.refresh_token)).status).toBe(400);
      expect((await refresh(rotated.refresh_token)).status).toBe(200);
    });

    it("refuses an expired refresh token until the next authorization", async () => {
      const grant = await connect();
      server.expireRefreshTokens();

      const response = await refresh(grant.refresh_token);
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: "invalid_grant" });

      const reconnected = await connect();
      expect((await refresh(reconnected.refresh_token)).status).toBe(200);
    });
  });

  describe("player", () => {
    let token: string;

    beforeEach(async () => {
      token = (await connect()).access_token;
    });

    it("plays a track of a playlist from a position", async () => {
      const response = await callApi(token, "PUT", "/me/player/play", {
        context_uri: offering,
        offset: { uri: secondSong.uri },
        position_ms: 42_000,
      });

      expect(response.status).toBe(204);
      expect(server.playback()).toEqual({
        contextUri: offering,
        track: secondSong,
        positionMs: 42_000,
        isPlaying: true,
      });
      const player = await callApi(token, "GET", "/me/player");
      expect(player.status).toBe(200);
      expect(await player.json()).toEqual({
        device: {
          id: "booth-mac",
          name: "Booth Mac",
          is_active: true,
          is_restricted: false,
          type: "Computer",
        },
        is_playing: true,
        progress_ms: 42_000,
        context: { uri: offering },
        item: { uri: secondSong.uri, name: "Second Song", duration_ms: 180_000 },
      });
    });

    it.each([
      ["the first track by default", {}, firstSong],
      ["the track at a position", { offset: { position: 1 } }, secondSong],
    ])("plays %s from the start", async (_case, body, track) => {
      await callApi(token, "PUT", "/me/player/play", { context_uri: offering, ...body });

      expect(server.playback()).toMatchObject({ track, positionMs: 0 });
    });

    it("pauses and resumes at the same position", async () => {
      await callApi(token, "PUT", "/me/player/play", { context_uri: offering, position_ms: 5000 });

      expect((await callApi(token, "PUT", "/me/player/pause")).status).toBe(204);
      expect(server.playback()).toMatchObject({ positionMs: 5000, isPlaying: false });

      expect((await callApi(token, "PUT", "/me/player/play")).status).toBe(204);
      expect(server.playback()).toMatchObject({ positionMs: 5000, isPlaying: true });
    });

    it.each([
      ["a pause with nothing loaded", "/me/player/pause", null],
      [
        "a pause of a paused track",
        "/me/player/pause",
        { contextUri: offering, track: firstSong, positionMs: 5000, isPlaying: false },
      ],
      [
        "a resume of a track that plays",
        "/me/player/play",
        { contextUri: offering, track: firstSong, positionMs: 5000, isPlaying: true },
      ],
    ])("answers 403 to %s", async (_case, path, playback) => {
      server.setPlayback(playback);

      const response = await callApi(token, "PUT", path);

      expect(response.status).toBe(403);
      expect(await response.json()).toEqual(restrictionViolated);
      expect(server.playback()).toEqual(playback);
    });

    it.each(["/me/player/play", "/me/player/pause"])(
      "answers 404 to %s with no active device",
      async (path) => {
        server.setConditions({ devices: [lobbyMac] });

        const response = await callApi(token, "PUT", path);

        expect(response.status).toBe(404);
        expect(await response.json()).toEqual(noActiveDevice);
        expect((await callApi(token, "GET", "/me/player")).status).toBe(204);
      },
    );

    it.each(["/me/player/play", "/me/player/pause"])(
      "answers 403 to %s on an account without Premium",
      async (path) => {
        server.setConditions({ isPremium: false });

        const response = await callApi(token, "PUT", path);

        expect(response.status).toBe(403);
        expect(await response.json()).toEqual(premiumRequired);
      },
    );

    it("plays on the device of the request and makes it active", async () => {
      const path = "/me/player/play?device_id=lobby-mac";
      expect((await callApi(token, "PUT", path, { context_uri: offering })).status).toBe(204);

      const devices = await callApi(token, "GET", "/me/player/devices");
      expect(devices.status).toBe(200);
      expect(await devices.json()).toEqual({
        devices: [
          {
            id: "booth-mac",
            name: "Booth Mac",
            is_active: false,
            is_restricted: false,
            type: "Computer",
          },
          {
            id: "lobby-mac",
            name: "Lobby Mac",
            is_active: true,
            is_restricted: false,
            type: "Computer",
          },
        ],
      });
    });

    it.each([
      ["an unknown device", "?device_id=other", { context_uri: offering }, 404],
      ["an unknown playlist", "", { context_uri: "spotify:playlist:other" }, 404],
      [
        "a track outside the playlist",
        "",
        { context_uri: offering, offset: { uri: "spotify:track:other" } },
        404,
      ],
      ["a negative position", "", { context_uri: offering, position_ms: -1 }, 400],
      ["an unknown field", "", { context_uri: offering, position: 1 }, 400],
      ["an offset without a playlist", "", { offset: { position: 1 } }, 400],
      ["a resume with nothing loaded", "", {}, 403],
    ])("refuses %s", async (_case, query, body, status) => {
      const response = await callApi(token, "PUT", `/me/player/play${query}`, body);

      expect(response.status).toBe(status);
      expect(server.playback()).toBeNull();
    });

    it("refuses a missing, an unknown, and an expired access token", async () => {
      const missing = await fetch(`${server.url}/v1/me/player`);
      const unknown = await callApi("other", "GET", "/me/player");
      clockMs = 3_599_999;
      expect((await callApi(token, "GET", "/me/player")).status).toBe(200);
      clockMs = 3_600_000;
      const expired = await callApi(token, "GET", "/me/player");

      for (const response of [missing, unknown, expired]) {
        expect(response.status).toBe(401);
        expect(await response.json()).toEqual(accessTokenExpired);
      }
    });

    it("answers 429 with Retry-After under a rate limit", async () => {
      server.setConditions({ retryAfterSeconds: 7 });
      const response = await callApi(token, "GET", "/me/player");

      expect(response.status).toBe(429);
      expect(response.headers.get("retry-after")).toBe("7");

      server.setConditions({ retryAfterSeconds: null });
      expect((await callApi(token, "GET", "/me/player")).status).toBe(200);
    });

    it("lists the link, the name, and the length of each song", async () => {
      const response = await callApi(token, "GET", "/playlists/offering/items");

      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({
        total: 2,
        items: [
          { item: { uri: firstSong.uri, name: "First Song", duration_ms: 240_000 } },
          { item: { uri: secondSong.uri, name: "Second Song", duration_ms: 180_000 } },
        ],
      });
    });

    it("gives 20 songs by default and the page that the query asks for", async () => {
      const page = z.object({
        total: z.number(),
        items: z.array(z.object({ item: z.object({ uri: z.string() }) })),
      });
      const tracks = Array.from({ length: 30 }, (_, index) => ({
        uri: `spotify:track:${index}`,
        name: `Song ${index}`,
        durationMs: 1000,
      }));
      const paged = await startSpotifyServer({
        now: () => clockMs,
        playlists: [{ id: "long", name: "Long", tracks }],
      });
      await server.stop();
      server = paged;
      token = (await connect()).access_token;

      const first = page.parse(await (await callApi(token, "GET", "/playlists/long/items")).json());
      const last = page.parse(
        await (await callApi(token, "GET", "/playlists/long/items?limit=50&offset=28")).json(),
      );

      expect(first).toMatchObject({ total: 30, items: { length: 20 } });
      expect(last).toEqual({
        total: 30,
        items: [{ item: { uri: "spotify:track:28" } }, { item: { uri: "spotify:track:29" } }],
      });
    });

    it("lists the followed playlists by page, in their order", async () => {
      const playlists = Array.from({ length: 30 }, (_, index) => ({
        id: `${index}`,
        name: `Playlist ${index}`,
        tracks: [],
        isFollowed: index !== 0,
      }));
      server.setPlaylists(playlists);
      server.setPlaylistTracks("28", [firstSong]);

      const first = await callApi(token, "GET", "/me/playlists");
      const last = await callApi(token, "GET", "/me/playlists?limit=50&offset=27");

      expect(first.status).toBe(200);
      expect(await first.json()).toMatchObject({
        total: 29,
        items: { length: 20, 0: { id: "1" } },
      });
      expect(await last.json()).toEqual({
        total: 29,
        items: [
          { id: "28", name: "Playlist 28", uri: "spotify:playlist:28" },
          { id: "29", name: "Playlist 29", uri: "spotify:playlist:29" },
        ],
      });
    });

    it.each(
      ["/playlists/offering/items", "/me/playlists"].flatMap((path) =>
        ["limit=51", "limit=0", "offset=-1"].map((query) => `${path}?${query}`),
      ),
    )("answers 400 to the page %s", async (path) => {
      expect((await callApi(token, "GET", path)).status).toBe(400);
    });

    it.each(["/playlists/other/items", "/me/other"])("answers 404 to %s", async (path) => {
      expect((await callApi(token, "GET", path)).status).toBe(404);
    });

    it("records each request with its time", async () => {
      const recorded = server.requests().length;
      clockMs = 50;
      await callApi(token, "PUT", "/me/player/play", { context_uri: offering });

      expect(server.requests().slice(recorded)).toEqual([
        {
          method: "PUT",
          url: "/v1/me/player/play",
          body: `{"context_uri":"${offering}"}`,
          receivedAtMs: 50,
        },
      ]);
    });

    it("lists the changed songs of a playlist until the reset", async () => {
      server.setPlaylistTracks("offering", [secondSong]);
      const changed = await callApi(token, "GET", "/playlists/offering/items");
      expect(await changed.json()).toMatchObject({
        total: 1,
        items: [{ item: { uri: secondSong.uri } }],
      });

      server.reset();
      token = (await connect()).access_token;
      const restored = await callApi(token, "GET", "/playlists/offering/items");
      expect(await restored.json()).toMatchObject({ total: 2 });
    });

    it("clears the state and the records on reset", async () => {
      await callApi(token, "PUT", "/me/player/play?device_id=lobby-mac", { context_uri: offering });
      server.setConditions({ isPremium: false });

      server.reset();

      expect(server.requests()).toEqual([]);
      expect(server.playback()).toBeNull();
      expect((await callApi(token, "GET", "/me/player")).status).toBe(401);
      token = (await connect()).access_token;
      const play = await callApi(token, "PUT", "/me/player/play", { context_uri: offering });
      expect(play.status).toBe(204);
      const player = await callApi(token, "GET", "/me/player");
      expect(await player.json()).toMatchObject({ device: { id: "booth-mac" } });
    });
  });
});

it("frees the port on stop", async () => {
  const first = await startSpotifyServer();
  await first.stop();
  const second = await startSpotifyServer({ port: first.port });
  await second.stop();

  expect(second.port).toBe(first.port);
});
