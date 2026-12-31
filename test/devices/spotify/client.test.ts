import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import {
  createSpotifyClient,
  type SpotifyTokens,
  type SpotifyTokenStore,
} from "../../../src/devices/spotify";
import { boundPort } from "../../fakes/ptzoptics-server";
import { startSpotifyServer } from "../../fakes/spotify-server";

const host = "127.0.0.1";
const clientId = "booth-client";
const redirectUri = "http://127.0.0.1:9/callback";
const scope = "user-modify-playback-state user-read-playback-state playlist-read-private";
const hourMs = 3_600_000;
const songs = Array.from({ length: 12 }, (_, index) => ({
  uri: `spotify:track:song${index}`,
  name: `Song ${index}`,
  durationMs: 180_000 + index,
}));
const chosenSong = { uri: "spotify:track:song3", name: "Song 3", durationMs: 180_003 };
const manySongs = Array.from({ length: 101 }, (_, index) => ({
  uri: `spotify:track:many${index}`,
  name: `Many ${index}`,
  durationMs: 1000 + index,
}));
const playCommand = {
  playlistUri: "spotify:playlist:offering",
  trackUri: chosenSong.uri,
  positionMs: 30_000,
};
const boothMac = { id: "booth-mac", name: "Booth Mac", isActive: true };
const lobbyMac = { id: "lobby-mac", name: "Lobby Mac", isActive: false };

function createMemoryStore(initial?: SpotifyTokens) {
  let tokens = initial;
  const store: SpotifyTokenStore = {
    read: async () => tokens,
    write: async (next) => {
      tokens = next;
    },
  };
  return { ...store, tokens: () => tokens };
}

describe("the client with the Spotify fake", () => {
  let server: Awaited<ReturnType<typeof startSpotifyServer>>;
  let store: ReturnType<typeof createMemoryStore>;
  let client: ReturnType<typeof createSpotifyClient>;
  let serverMs: number;
  let clientMs: number;

  async function approve(): Promise<{ code: string; codeVerifier: string; redirectUri: string }> {
    const { authorizeUrl, state, codeVerifier } = client.startSignIn(redirectUri);
    const response = await fetch(authorizeUrl, { redirect: "manual" });
    const { searchParams } = new URL(response.headers.get("location") ?? "");
    expect(searchParams.get("state")).toBe(state);
    return { code: searchParams.get("code") ?? "", codeVerifier, redirectUri };
  }

  async function signIn(): Promise<SpotifyTokens> {
    expect(await client.finishSignIn(await approve())).toEqual({ ok: true });
    return storedTokens();
  }

  function storedTokens(): SpotifyTokens {
    const tokens = store.tokens();
    if (tokens === undefined) {
      throw new Error("The store has no tokens");
    }
    return tokens;
  }

  function sentRequests(): string[] {
    return server.requests().map(({ method, url }) => `${method} ${url}`);
  }

  function passTime(durationMs: number): void {
    serverMs += durationMs;
    clientMs += durationMs;
  }

  beforeEach(async () => {
    serverMs = 0;
    clientMs = 1_000_000;
    server = await startSpotifyServer({
      now: () => serverMs,
      playlists: [
        { id: "offering", name: "Offering", tracks: songs },
        { id: "many", name: "Many", tracks: manySongs },
      ],
      conditions: { devices: [boothMac, lobbyMac] },
    });
    store = createMemoryStore();
    client = createSpotifyClient({
      clientId,
      tokenStore: store,
      accountsUrl: server.url,
      apiUrl: server.url,
      now: () => clientMs,
    });
  });

  afterEach(async () => {
    await server.stop();
  });

  describe("sign-in", () => {
    it("builds the authorize URL with PKCE and state", () => {
      const { authorizeUrl, state, codeVerifier } = client.startSignIn(redirectUri);
      const { origin, pathname, searchParams } = new URL(authorizeUrl);

      expect(`${origin}${pathname}`).toBe(`${server.url}/authorize`);
      expect(Object.fromEntries(searchParams)).toEqual({
        client_id: clientId,
        response_type: "code",
        redirect_uri: redirectUri,
        code_challenge_method: "S256",
        code_challenge: createHash("sha256").update(codeVerifier).digest("base64url"),
        state,
        scope,
      });
      expect(codeVerifier).toMatch(/^[\w-]{43,128}$/);
      expect(state).toMatch(/^[\w-]{22}$/);
    });

    it("uses another state and another verifier each time", () => {
      const first = client.startSignIn(redirectUri);
      const second = client.startSignIn(redirectUri);

      expect(second.state).not.toBe(first.state);
      expect(second.codeVerifier).not.toBe(first.codeVerifier);
    });

    it("stores tokens with the three scopes", async () => {
      const tokens = await signIn();

      expect(tokens).toEqual({
        accessToken: expect.any(String),
        refreshToken: expect.any(String),
        expiresAtMs: clientMs + hourMs,
        authorizedAtMs: clientMs,
      });
      expect(server.grantedScope(tokens.accessToken)).toBe(scope);
    });

    it("reports a refused code and stores nothing", async () => {
      const exchange = await approve();

      expect(await client.finishSignIn({ ...exchange, code: "wrong" })).toEqual({
        ok: false,
        error: { kind: "token-refused", reason: "invalid_grant" },
      });
      expect(store.tokens()).toBeUndefined();
    });

    it("sends no request without tokens or after a sign-out", async () => {
      const notSignedIn = { ok: false, error: { kind: "not-signed-in" } } as const;
      expect(await client.play(playCommand)).toEqual(notSignedIn);
      expect(server.requests()).toEqual([]);

      await signIn();
      await client.signOut();
      const sent = server.requests().length;

      expect(store.tokens()).toBeUndefined();
      expect(await client.readPlayback()).toEqual(notSignedIn);
      expect(server.requests()).toHaveLength(sent);
    });
  });

  describe("playback", () => {
    beforeEach(async () => {
      await signIn();
    });

    it("plays a playlist at one track and position with the exact body", async () => {
      expect(await client.play(playCommand)).toEqual({ ok: true });

      expect(server.requests().at(-1)).toMatchObject({
        method: "PUT",
        url: "/v1/me/player/play",
        body: '{"context_uri":"spotify:playlist:offering","offset":{"uri":"spotify:track:song3"},"position_ms":30000}',
      });
      expect(server.playback()).toMatchObject({ track: chosenSong, positionMs: 30_000 });
    });

    it("pauses, resumes, and reads the playback state", async () => {
      await client.play(playCommand);
      const playback = {
        isPlaying: true,
        positionMs: 30_000,
        contextUri: playCommand.playlistUri,
        song: chosenSong,
        device: boothMac,
      };
      expect(await client.readPlayback()).toEqual({ ok: true, value: playback });

      expect(await client.pause()).toEqual({ ok: true });
      expect(await client.readPlayback()).toEqual({
        ok: true,
        value: { ...playback, isPlaying: false },
      });

      expect(await client.resume()).toEqual({ ok: true });
      expect(server.requests().at(-1)).toMatchObject({ url: "/v1/me/player/play", body: "" });
      expect(await client.readPlayback()).toEqual({ ok: true, value: playback });
    });

    it("sends each command to the device that the caller names", async () => {
      const target = { deviceId: "lobby-mac" };

      expect(await client.play({ ...playCommand, ...target })).toEqual({ ok: true });
      expect(await client.pause(target)).toEqual({ ok: true });
      expect(await client.resume(target)).toEqual({ ok: true });

      expect(sentRequests().slice(-3)).toEqual([
        "PUT /v1/me/player/play?device_id=lobby-mac",
        "PUT /v1/me/player/pause?device_id=lobby-mac",
        "PUT /v1/me/player/play?device_id=lobby-mac",
      ]);
      expect(await client.listDevices()).toEqual({
        ok: true,
        value: [
          { ...boothMac, isActive: false },
          { ...lobbyMac, isActive: true },
        ],
      });
    });

    it("reads an idle player and no active device as different states", async () => {
      expect(await client.readPlayback()).toEqual({
        ok: true,
        value: {
          isPlaying: false,
          positionMs: null,
          contextUri: null,
          song: null,
          device: boothMac,
        },
      });

      server.setConditions({ devices: [] });
      expect(await client.readPlayback()).toEqual({ ok: true, value: undefined });
    });

    it("reports no active device for each command", async () => {
      server.setConditions({ devices: [lobbyMac] });
      const noActiveDevice = { ok: false, error: { kind: "no-active-device" } } as const;

      expect(await client.play(playCommand)).toEqual(noActiveDevice);
      expect(await client.resume()).toEqual(noActiveDevice);
      expect(await client.pause()).toEqual(noActiveDevice);
    });

    it("reports a forbidden command with the reason", async () => {
      server.setConditions({ isPremium: false });

      expect(await client.play(playCommand)).toEqual({
        ok: false,
        error: { kind: "forbidden", reason: "PREMIUM_REQUIRED" },
      });
    });

    it("reports a rate limit and does not retry", async () => {
      server.setConditions({ retryAfterSeconds: 7 });
      const sent = server.requests().length;

      expect(await client.play(playCommand)).toEqual({
        ok: false,
        error: { kind: "rate-limit", retryAfterSeconds: 7 },
      });
      expect(server.requests()).toHaveLength(sent + 1);
      expect(store.tokens()).toBeDefined();
    });
  });

  describe("playlists", () => {
    beforeEach(async () => {
      await signIn();
    });

    it("reads the playlists of the account with their names", async () => {
      expect(await client.listPlaylists()).toEqual({
        ok: true,
        value: [
          { uri: "spotify:playlist:offering", name: "Offering" },
          { uri: "spotify:playlist:many", name: "Many" },
        ],
      });
      expect(sentRequests().at(-1)).toBe("GET /v1/me/playlists?limit=50&offset=0");
    });

    it("reads the 12 songs of a playlist with their names and lengths", async () => {
      expect(await client.listPlaylistSongs("offering")).toEqual({ ok: true, value: songs });
    });

    it("reads each page of a long playlist", async () => {
      expect(await client.listPlaylistSongs("many")).toEqual({ ok: true, value: manySongs });
      expect(sentRequests().slice(-3)).toEqual([
        "GET /v1/playlists/many/items?limit=50&offset=0",
        "GET /v1/playlists/many/items?limit=50&offset=50",
        "GET /v1/playlists/many/items?limit=50&offset=100",
      ]);
    });

    it.each(["other", "../me"])("reports playlist %s as not found", async (playlistId) => {
      expect(await client.listPlaylistSongs(playlistId)).toEqual({
        ok: false,
        error: { kind: "not-found" },
      });
    });
  });

  describe("refresh", () => {
    let signedIn: SpotifyTokens;

    beforeEach(async () => {
      signedIn = await signIn();
    });

    function sentAfterSignIn(): string[] {
      return sentRequests().slice(2);
    }

    it("refreshes only when the access token ends within 60 s", async () => {
      passTime(hourMs - 60_001);
      await client.listDevices();
      expect(sentAfterSignIn()).toEqual(["GET /v1/me/player/devices"]);

      passTime(1);
      expect(await client.listDevices()).toMatchObject({ ok: true });
      expect(sentAfterSignIn().slice(1)).toEqual(["POST /api/token", "GET /v1/me/player/devices"]);
    });

    it("refreshes one time after a 401, then succeeds", async () => {
      serverMs += hourMs;

      expect(await client.play(playCommand)).toEqual({ ok: true });

      expect(sentAfterSignIn()).toEqual([
        "PUT /v1/me/player/play",
        "POST /api/token",
        "PUT /v1/me/player/play",
      ]);
    });

    it("keeps the refresh token and the sign-in time when the reply has no refresh token", async () => {
      passTime(hourMs);
      await client.listDevices();

      expect(storedTokens()).toEqual({
        accessToken: expect.any(String),
        refreshToken: signedIn.refreshToken,
        expiresAtMs: clientMs + hourMs,
        authorizedAtMs: signedIn.authorizedAtMs,
      });
      expect(storedTokens().accessToken).not.toBe(signedIn.accessToken);
    });

    it("stores a rotated refresh token and uses it for the next refresh", async () => {
      server.setConditions({ rotatesRefreshTokens: true });

      passTime(hourMs);
      expect(await client.listDevices()).toMatchObject({ ok: true });
      const rotated = storedTokens();
      expect(rotated.refreshToken).not.toBe(signedIn.refreshToken);
      expect(rotated.authorizedAtMs).toBe(signedIn.authorizedAtMs);

      passTime(hourMs);
      expect(await client.listDevices()).toMatchObject({ ok: true });
      expect(storedTokens().refreshToken).not.toBe(rotated.refreshToken);
    });

    it.each([
      ["before the calls", (): void => passTime(hourMs)],
      [
        "after a 401",
        (): void => {
          serverMs += hourMs;
        },
      ],
    ])("shares one refresh between two calls %s", async (_case, expire) => {
      server.setConditions({ rotatesRefreshTokens: true });
      expire();

      const results = await Promise.all([client.listDevices(), client.readPlayback()]);

      expect(results).toMatchObject([{ ok: true }, { ok: true }]);
      expect(sentAfterSignIn().filter((request) => request === "POST /api/token")).toHaveLength(1);
    });

    it("reports an ended sign-in and clears the tokens", async () => {
      server.expireRefreshTokens();
      passTime(hourMs);

      expect(await client.play(playCommand)).toEqual({
        ok: false,
        error: { kind: "sign-in-ended" },
      });

      expect(store.tokens()).toBeUndefined();
      expect(sentAfterSignIn()).toEqual(["POST /api/token"]);
    });

    it("keeps no tokens when a sign-out comes during a refresh", async () => {
      passTime(hourMs);
      const read = client.listDevices();
      await client.signOut();

      expect(await read).toEqual({ ok: false, error: { kind: "not-signed-in" } });
      expect(store.tokens()).toBeUndefined();
    });
  });
});

it("reports a refused connection and keeps the tokens", async () => {
  const server = await startSpotifyServer();
  await server.stop();
  const tokens = {
    accessToken: "access",
    refreshToken: "refresh",
    expiresAtMs: 0,
    authorizedAtMs: 0,
  };
  const store = createMemoryStore(tokens);
  const client = createSpotifyClient({
    clientId,
    tokenStore: store,
    accountsUrl: server.url,
    apiUrl: server.url,
  });

  expect(await client.pause()).toEqual({
    ok: false,
    error: { kind: "network", reason: "ECONNREFUSED" },
  });
  expect(store.tokens()).toEqual(tokens);
});

it("signs in at the Spotify accounts host by default", () => {
  const client = createSpotifyClient({ clientId, tokenStore: createMemoryStore() });

  expect(client.startSignIn(redirectUri).authorizeUrl).toStartWith(
    "https://accounts.spotify.com/authorize?",
  );
});

describe("the client with a scripted server", () => {
  const validTokens = {
    accessToken: "access-secret",
    refreshToken: "refresh-secret",
    expiresAtMs: 2 * hourMs,
    authorizedAtMs: 0,
  };
  const expiredTokens = { ...validTokens, expiresAtMs: 0 };
  let server: ReturnType<typeof createServer>;
  let requests: IncomingMessage[];

  async function connectClient(
    tokenStore: SpotifyTokenStore,
    answer: (response: ServerResponse) => unknown,
  ) {
    server.on("request", (request, response) => {
      requests.push(request);
      answer(response);
    });
    server.listen(0, host);
    await once(server, "listening");
    const url = `http://${host}:${boundPort(server.address())}`;
    return createSpotifyClient({
      clientId,
      tokenStore,
      accountsUrl: url,
      apiUrl: url,
      timeoutMs: 200,
      now: () => 0,
    });
  }

  beforeEach(() => {
    server = createServer();
    requests = [];
  });

  afterEach(async () => {
    const closed = once(server, "close");
    server.close();
    server.closeAllConnections();
    await closed;
  });

  it.each([
    [
      "invalid_client",
      400,
      '{"error":"invalid_client"}',
      { kind: "token-refused", reason: "invalid_client" },
    ],
    ["a 429", 429, "", { kind: "rate-limit", retryAfterSeconds: undefined }],
    ["a 503", 503, "Unavailable", { kind: "unexpected-reply", status: 503 }],
    ["a grant without a token", 200, "{}", { kind: "unexpected-reply", status: 200 }],
  ] as const)("keeps the tokens after %s on a refresh", async (_case, status, body, error) => {
    const store = createMemoryStore(expiredTokens);
    const client = await connectClient(store, (response) => response.writeHead(status).end(body));

    expect(await client.pause()).toEqual({ ok: false, error });

    expect(store.tokens()).toEqual(expiredTokens);
    expect(requests).toHaveLength(1);
    expect(requests[0]?.headers).toMatchObject({
      "content-type": expect.stringContaining("application/x-www-form-urlencoded"),
    });
    expect(requests[0]?.headers.authorization).toBeUndefined();
  });

  it("refuses a sign-in without a refresh token", async () => {
    const store = createMemoryStore();
    const client = await connectClient(store, (response) =>
      response.end('{"access_token":"access","expires_in":3600}'),
    );

    expect(await client.finishSignIn({ code: "code", codeVerifier: "v", redirectUri })).toEqual({
      ok: false,
      error: { kind: "unexpected-reply", status: 200 },
    });
    expect(store.tokens()).toBeUndefined();
  });

  it("times out without a reply", async () => {
    const client = await connectClient(createMemoryStore(validTokens), () => {});

    expect(await client.pause()).toEqual({ ok: false, error: { kind: "timeout", timeoutMs: 200 } });
  });

  it("stops after a second 401", async () => {
    const client = await connectClient(createMemoryStore(validTokens), (response) => {
      if (requests.at(-1)?.url === "/api/token") {
        response.end('{"access_token":"other-secret","expires_in":3600}');
      } else {
        response.writeHead(401).end();
      }
    });

    expect(await client.pause()).toEqual({
      ok: false,
      error: { kind: "unexpected-reply", status: 401 },
    });
    expect(requests.map(({ url }) => url)).toEqual([
      "/v1/me/player/pause",
      "/api/token",
      "/v1/me/player/pause",
    ]);
  });

  it.each([
    ["a 500", 500, "", { kind: "unexpected-reply", status: 500 }],
    ["a 403 without a reason", 403, "Forbidden", { kind: "forbidden", reason: undefined }],
    ["a body that is not JSON", 200, "<html>", { kind: "unexpected-reply", status: 200 }],
    ["a body of another shape", 200, "{}", { kind: "unexpected-reply", status: 200 }],
  ] as const)("reports %s on a read", async (_case, status, body, error) => {
    const client = await connectClient(createMemoryStore(validTokens), (response) =>
      response.writeHead(status).end(body),
    );

    expect(await client.readPlayback()).toEqual({ ok: false, error });
  });

  it("skips a playlist item that Spotify no longer has", async () => {
    const client = await connectClient(createMemoryStore(validTokens), (response) =>
      response.end(
        '{"total":2,"items":[{"item":null},{"item":{"uri":"spotify:track:a","name":"A","duration_ms":1}}]}',
      ),
    );

    expect(await client.listPlaylistSongs("offering")).toEqual({
      ok: true,
      value: [{ uri: "spotify:track:a", name: "A", durationMs: 1 }],
    });
  });

  it("skips an empty entry in the list of playlists", async () => {
    const client = await connectClient(createMemoryStore(validTokens), (response) =>
      response.end('{"total":2,"items":[null,{"uri":"spotify:playlist:a","name":"A"}]}'),
    );

    expect(await client.listPlaylists()).toEqual({
      ok: true,
      value: [{ uri: "spotify:playlist:a", name: "A" }],
    });
  });
});
