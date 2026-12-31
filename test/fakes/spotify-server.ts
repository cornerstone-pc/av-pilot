import { createHash, randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { text } from "node:stream/consumers";
import { z } from "zod";
import { boundPort } from "./ptzoptics-server";

type Track = { uri: string; name: string; durationMs: number };

type Playlist = { id: string; name: string; tracks: Track[]; isFollowed?: boolean };

type Device = { id: string | null; name: string; isActive: boolean };

type Conditions = {
  devices: Device[];
  isPremium: boolean;
  isAuthorizationApproved: boolean;
  rotatesRefreshTokens: boolean;
  retryAfterSeconds: number | null;
};

type Playback = { contextUri: string; track: Track; positionMs: number; isPlaying: boolean };

export type ReceivedRequest = { method: string; url: string; body: string; receivedAtMs: number };

type Reply = { status: number; headers?: Record<string, string>; body?: object };

type Authorization = {
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  scope: string;
};

type RefreshGrant = { clientId: string; scope: string };

type AccessGrant = { expiresAtMs: number; scope: string };

type SpotifyServerOptions = {
  port?: number;
  now?: () => number;
  playlists?: Playlist[];
  conditions?: Partial<Conditions>;
  onRequest?: (request: ReceivedRequest) => void;
};

const host = "127.0.0.1";
const accessTokenSeconds = 3600;
const noContent: Reply = { status: 204 };
const notFound = apiError(404, "Service not found");
const restrictionViolated = apiError(403, "Player command failed: Restriction violated", "UNKNOWN");
const invalidGrant: Reply = { status: 400, body: { error: "invalid_grant" } };
const invalidRequest: Reply = { status: 400, body: { error: "invalid_request" } };

const defaultConditions: Conditions = {
  devices: [{ id: "booth-mac", name: "Booth Mac", isActive: true }],
  isPremium: true,
  isAuthorizationApproved: true,
  rotatesRefreshTokens: false,
  retryAfterSeconds: null,
};

const authorizeQuerySchema = z.object({
  client_id: z.string().min(1),
  response_type: z.literal("code"),
  redirect_uri: z.url(),
  code_challenge_method: z.literal("S256"),
  code_challenge: z.string().min(1),
  state: z.string().optional(),
  scope: z.string().default(""),
});

const codeFormSchema = z.object({
  code: z.string(),
  redirect_uri: z.string(),
  client_id: z.string(),
  code_verifier: z.string(),
});

const pageQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  offset: z.coerce.number().int().nonnegative().default(0),
});

const refreshFormSchema = z.object({ refresh_token: z.string(), client_id: z.string() });

const playCommandSchema = z
  .strictObject({
    context_uri: z.string().optional(),
    offset: z
      .union([
        z.strictObject({ uri: z.string() }),
        z.strictObject({ position: z.int().nonnegative() }),
      ])
      .optional(),
    position_ms: z.int().nonnegative().optional(),
  })
  .refine(({ context_uri, offset }) => context_uri !== undefined || offset === undefined);

type PlayCommand = z.infer<typeof playCommandSchema>;

function apiError(status: number, message: string, reason?: string): Reply {
  return { status, body: { error: { status, message, reason } } };
}

function parsePlayCommand(body: string): PlayCommand | null {
  if (body === "") {
    return {};
  }
  try {
    return playCommandSchema.safeParse(JSON.parse(body)).data ?? null;
  } catch {
    return null;
  }
}

function findTrack(tracks: Track[], offset: PlayCommand["offset"]): Track | undefined {
  if (offset === undefined) {
    return tracks[0];
  }
  return "uri" in offset ? tracks.find(({ uri }) => uri === offset.uri) : tracks[offset.position];
}

function encodeTrack({ uri, name, durationMs }: Track) {
  return { uri, name, duration_ms: durationMs };
}

function encodeDevice({ id, name, isActive }: Device) {
  return { id, name, is_active: isActive, is_restricted: false, type: "Computer" };
}

export async function startSpotifyServer({
  port = 0,
  now = () => performance.now(),
  playlists: startPlaylists = [],
  conditions: startConditions = {},
  onRequest,
}: SpotifyServerOptions = {}) {
  let conditions: Conditions = { ...defaultConditions, ...startConditions };
  let playlists = startPlaylists;
  let requests: ReceivedRequest[] = [];
  let playback: Playback | null = null;
  const authorizations = new Map<string, Authorization>();
  const accessGrants = new Map<string, AccessGrant>();
  const refreshGrants = new Map<string, RefreshGrant>();

  function authorize(query: URLSearchParams): Reply {
    const parsed = authorizeQuerySchema.safeParse(Object.fromEntries(query));
    if (!parsed.success) {
      return invalidRequest;
    }
    const { client_id, redirect_uri, code_challenge, state, scope } = parsed.data;
    const location = new URL(redirect_uri);
    if (conditions.isAuthorizationApproved) {
      const code = randomUUID();
      authorizations.set(code, {
        clientId: client_id,
        redirectUri: redirect_uri,
        codeChallenge: code_challenge,
        scope,
      });
      location.searchParams.set("code", code);
    } else {
      location.searchParams.set("error", "access_denied");
    }
    if (state !== undefined) {
      location.searchParams.set("state", state);
    }
    return { status: 302, headers: { Location: location.href } };
  }

  function issueAccessToken(scope: string) {
    const accessToken = randomUUID();
    accessGrants.set(accessToken, { expiresAtMs: now() + accessTokenSeconds * 1000, scope });
    return {
      access_token: accessToken,
      token_type: "Bearer",
      expires_in: accessTokenSeconds,
      scope,
    };
  }

  function issueRefreshToken(grant: RefreshGrant): string {
    const refreshToken = randomUUID();
    refreshGrants.set(refreshToken, grant);
    return refreshToken;
  }

  function exchangeCode(form: Record<string, string>): Reply {
    const parsed = codeFormSchema.safeParse(form);
    if (!parsed.success) {
      return invalidRequest;
    }
    const { code, redirect_uri, client_id, code_verifier } = parsed.data;
    const authorization = authorizations.get(code);
    const codeChallenge = createHash("sha256").update(code_verifier).digest("base64url");
    if (
      authorization === undefined ||
      authorization.clientId !== client_id ||
      authorization.redirectUri !== redirect_uri ||
      authorization.codeChallenge !== codeChallenge
    ) {
      return invalidGrant;
    }
    authorizations.delete(code);
    const { clientId, scope } = authorization;
    return {
      status: 200,
      body: {
        ...issueAccessToken(scope),
        refresh_token: issueRefreshToken({ clientId, scope }),
      },
    };
  }

  function refreshAccess(form: Record<string, string>): Reply {
    const parsed = refreshFormSchema.safeParse(form);
    if (!parsed.success) {
      return invalidRequest;
    }
    const { refresh_token, client_id } = parsed.data;
    const grant = refreshGrants.get(refresh_token);
    if (grant === undefined || grant.clientId !== client_id) {
      return invalidGrant;
    }
    const access = issueAccessToken(grant.scope);
    if (!conditions.rotatesRefreshTokens) {
      return { status: 200, body: access };
    }
    refreshGrants.delete(refresh_token);
    return { status: 200, body: { ...access, refresh_token: issueRefreshToken(grant) } };
  }

  function answerTokenRequest(body: string): Reply {
    const form = Object.fromEntries(new URLSearchParams(body));
    switch (form["grant_type"] ?? "") {
      case "authorization_code":
        return exchangeCode(form);
      case "refresh_token":
        return refreshAccess(form);
      default:
        return { status: 400, body: { error: "unsupported_grant_type" } };
    }
  }

  function refusePlayerCommand(deviceId: string | null): Reply | null {
    if (!conditions.isPremium) {
      return apiError(403, "Player command failed: Premium required", "PREMIUM_REQUIRED");
    }
    if (deviceId !== null) {
      return conditions.devices.some(({ id }) => id === deviceId)
        ? null
        : apiError(404, "Device not found");
    }
    return conditions.devices.some(({ isActive }) => isActive)
      ? null
      : apiError(404, "Player command failed: No active device found", "NO_ACTIVE_DEVICE");
  }

  function activateDevice(deviceId: string | null): void {
    if (deviceId !== null) {
      const devices = conditions.devices.map((device) => ({
        ...device,
        isActive: device.id === deviceId,
      }));
      conditions = { ...conditions, devices };
    }
  }

  function play(deviceId: string | null, body: string): Reply {
    const command = parsePlayCommand(body);
    if (command === null) {
      return apiError(400, "Malformed json");
    }
    const { context_uri: contextUri, offset, position_ms: positionMs } = command;
    if (contextUri === undefined) {
      if (playback === null || (playback.isPlaying && positionMs === undefined)) {
        return restrictionViolated;
      }
      playback = {
        ...playback,
        positionMs: positionMs ?? playback.positionMs,
        isPlaying: true,
      };
    } else {
      const playlist = playlists.find(({ id }) => `spotify:playlist:${id}` === contextUri);
      const track = findTrack(playlist?.tracks ?? [], offset);
      if (track === undefined) {
        return apiError(404, "Resource not found");
      }
      playback = { contextUri, track, positionMs: positionMs ?? 0, isPlaying: true };
    }
    activateDevice(deviceId);
    return noContent;
  }

  function pause(): Reply {
    if (playback === null || !playback.isPlaying) {
      return restrictionViolated;
    }
    playback = { ...playback, isPlaying: false };
    return noContent;
  }

  function describePlayer(): Reply {
    const device = conditions.devices.find(({ isActive }) => isActive);
    if (device === undefined) {
      return noContent;
    }
    return {
      status: 200,
      body: {
        device: encodeDevice(device),
        is_playing: playback?.isPlaying ?? false,
        progress_ms: playback?.positionMs ?? null,
        context: playback === null ? null : { uri: playback.contextUri },
        item: playback === null ? null : encodeTrack(playback.track),
      },
    };
  }

  function listPlaylistItems(playlistId: string | undefined, query: URLSearchParams): Reply {
    const page = pageQuerySchema.safeParse(Object.fromEntries(query));
    if (!page.success) {
      return apiError(400, "Invalid limit or offset");
    }
    const playlist = playlists.find(({ id }) => id === playlistId);
    if (playlist === undefined) {
      return apiError(404, "Resource not found");
    }
    const { limit, offset } = page.data;
    const items = playlist.tracks
      .slice(offset, offset + limit)
      .map((track) => ({ item: encodeTrack(track) }));
    return { status: 200, body: { total: playlist.tracks.length, items } };
  }

  function listFollowedPlaylists(query: URLSearchParams): Reply {
    const page = pageQuerySchema.safeParse(Object.fromEntries(query));
    if (!page.success) {
      return apiError(400, "Invalid limit or offset");
    }
    const followed = playlists.filter(({ isFollowed = true }) => isFollowed);
    const { limit, offset } = page.data;
    const items = followed
      .slice(offset, offset + limit)
      .map(({ id, name }) => ({ id, name, uri: `spotify:playlist:${id}` }));
    return { status: 200, body: { total: followed.length, items } };
  }

  function answerApiRequest(route: string, query: URLSearchParams, body: string): Reply {
    const deviceId = query.get("device_id");
    switch (route) {
      case "PUT /v1/me/player/play":
        return refusePlayerCommand(deviceId) ?? play(deviceId, body);
      case "PUT /v1/me/player/pause":
        return refusePlayerCommand(deviceId) ?? pause();
      case "GET /v1/me/player":
        return describePlayer();
      case "GET /v1/me/player/devices":
        return { status: 200, body: { devices: conditions.devices.map(encodeDevice) } };
      case "GET /v1/me/playlists":
        return listFollowedPlaylists(query);
      default: {
        const playlistRoute = /^GET \/v1\/playlists\/([^/]+)\/items$/.exec(route);
        return playlistRoute === null ? notFound : listPlaylistItems(playlistRoute[1], query);
      }
    }
  }

  function refuseApiRequest(authorization: string | undefined, receivedAtMs: number): Reply | null {
    const accessToken = authorization?.replace(/^Bearer /, "") ?? "";
    const expiresAtMs = accessGrants.get(accessToken)?.expiresAtMs;
    if (expiresAtMs === undefined || expiresAtMs <= receivedAtMs) {
      return apiError(401, "The access token expired");
    }
    if (conditions.retryAfterSeconds !== null) {
      const headers = { "Retry-After": String(conditions.retryAfterSeconds) };
      return { ...apiError(429, "API rate limit exceeded"), headers };
    }
    return null;
  }

  function answer(received: ReceivedRequest, authorization: string | undefined): Reply {
    const { method, url, body, receivedAtMs } = received;
    const { pathname, searchParams } = new URL(url, `http://${host}`);
    const route = `${method} ${pathname}`;
    if (route === "GET /authorize") {
      return authorize(searchParams);
    }
    if (route === "POST /api/token") {
      return answerTokenRequest(body);
    }
    return pathname.startsWith("/v1/")
      ? (refuseApiRequest(authorization, receivedAtMs) ??
          answerApiRequest(route, searchParams, body))
      : notFound;
  }

  async function handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const { method = "", url = "", headers } = request;
    const received = { method, url, body: await text(request), receivedAtMs: now() };
    requests.push(received);
    onRequest?.(received);
    const reply = answer(received, headers.authorization);
    if (reply.body === undefined) {
      response.writeHead(reply.status, reply.headers).end();
      return;
    }
    response
      .writeHead(reply.status, { "Content-Type": "application/json", ...reply.headers })
      .end(JSON.stringify(reply.body));
  }

  const server = createServer((request, response) => {
    handle(request, response).catch((error: Error) => response.destroy(error));
  });
  server.listen(port, host);
  await once(server, "listening");
  const listeningPort = boundPort(server.address());

  return {
    port: listeningPort,
    url: `http://${host}:${listeningPort}`,
    requests: (): readonly ReceivedRequest[] => [...requests],
    playback: (): Readonly<Playback> | null => playback,
    grantedScope: (accessToken: string): string | undefined => accessGrants.get(accessToken)?.scope,
    setConditions(changes: Partial<Conditions>): void {
      conditions = { ...conditions, ...changes };
    },
    setPlaylistTracks(playlistId: string, tracks: Track[]): void {
      playlists = playlists.map((playlist) =>
        playlist.id === playlistId ? { ...playlist, tracks } : playlist,
      );
    },
    setPlaylists(next: Playlist[]): void {
      playlists = next;
    },
    setPlayback(next: Playback | null): void {
      playback = next;
    },
    expireRefreshTokens(): void {
      refreshGrants.clear();
    },
    reset(): void {
      conditions = { ...defaultConditions, ...startConditions };
      playlists = startPlaylists;
      requests = [];
      playback = null;
      authorizations.clear();
      accessGrants.clear();
      refreshGrants.clear();
    },
    async stop(): Promise<void> {
      const closed = once(server, "close");
      server.close();
      server.closeAllConnections();
      await closed;
    },
  };
}
