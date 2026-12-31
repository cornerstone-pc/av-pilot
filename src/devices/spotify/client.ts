import { z } from "zod";
import { sendRequest, type HttpReply } from "./http";
import { createSignIn, type AccessError, type SpotifyTokenStore } from "./sign-in";

type SpotifyClientOptions = {
  clientId: string;
  tokenStore: SpotifyTokenStore;
  accountsUrl?: string;
  apiUrl?: string;
  timeoutMs?: number;
  now?: () => number;
};

type Song = { uri: string; name: string; durationMs: number };

type Playlist = { uri: string; name: string };

type Device = { id: string | null; name: string; isActive: boolean };

type Playback = {
  isPlaying: boolean;
  positionMs: number | null;
  contextUri: string | null;
  song: Song | null;
  device: Device;
};

type DeviceTarget = { deviceId?: string };

type PlayCommand = DeviceTarget & { playlistUri: string; trackUri: string; positionMs: number };

type StatusError =
  | { kind: "no-active-device" }
  | { kind: "not-found" }
  | { kind: "forbidden"; reason: string | undefined }
  | { kind: "unexpected-reply"; status: number };

type Failure = { ok: false; error: AccessError | StatusError };

type ReadResult<Value> = { ok: true; value: Value } | Failure;

type CommandResult = { ok: true } | Failure;

const itemsPerPage = 50;

const refusalSchema = z.object({ error: z.object({ reason: z.string() }) });

const songSchema = z
  .object({ uri: z.string(), name: z.string(), duration_ms: z.number() })
  .transform(({ uri, name, duration_ms }): Song => ({ uri, name, durationMs: duration_ms }));

const deviceSchema = z
  .object({ id: z.string().nullable(), name: z.string(), is_active: z.boolean() })
  .transform(({ id, name, is_active }): Device => ({ id, name, isActive: is_active }));

const devicesSchema = z.object({ devices: z.array(deviceSchema) });

const playbackSchema = z
  .object({
    is_playing: z.boolean(),
    progress_ms: z.number().nullable(),
    context: z.object({ uri: z.string() }).nullable(),
    item: songSchema.nullable(),
    device: deviceSchema,
  })
  .transform(({ is_playing, progress_ms, context, item, device }): Playback => ({
    isPlaying: is_playing,
    positionMs: progress_ms,
    contextUri: context?.uri ?? null,
    song: item,
    device,
  }))
  .optional();

const songPageSchema = z.object({
  total: z.int().nonnegative(),
  items: z
    .array(z.object({ item: songSchema.nullable() }))
    .transform((entries) => entries.flatMap(({ item }) => item ?? [])),
});

const playlistPageSchema = z.object({
  total: z.int().nonnegative(),
  items: z
    .array(z.object({ uri: z.string(), name: z.string() }).nullable())
    .transform((entries) => entries.flatMap((playlist) => playlist ?? [])),
});

function isSuccess(status: number): boolean {
  return status >= 200 && status < 300;
}

function statusError(status: number, body: unknown): StatusError {
  switch (status) {
    case 403:
      return { kind: "forbidden", reason: refusalSchema.safeParse(body).data?.error.reason };
    case 404:
      return { kind: "not-found" };
    default:
      return { kind: "unexpected-reply", status };
  }
}

export function createSpotifyClient({
  clientId,
  tokenStore,
  accountsUrl = "https://accounts.spotify.com",
  apiUrl = "https://api.spotify.com",
  timeoutMs = 5000,
  now = Date.now,
}: SpotifyClientOptions) {
  const { startSignIn, finishSignIn, signOut, readAccess, replaceAccess } = createSignIn({
    clientId,
    tokenStore,
    accountsUrl,
    timeoutMs,
    now,
  });

  async function callApi(
    method: "GET" | "PUT",
    path: string,
    body?: object,
  ): Promise<HttpReply | { ok: false; error: AccessError }> {
    async function sendWith(accessToken: string): Promise<HttpReply> {
      const headers = { Authorization: `Bearer ${accessToken}` };
      const init =
        body === undefined
          ? { method, headers }
          : {
              method,
              headers: { ...headers, "Content-Type": "application/json" },
              body: JSON.stringify(body),
            };
      return await sendRequest(`${apiUrl}/v1${path}`, init, timeoutMs);
    }

    const access = await readAccess();
    if (!access.ok) {
      return access;
    }
    const reply = await sendWith(access.accessToken);
    if (!reply.ok || reply.status !== 401) {
      return reply;
    }
    const replacement = await replaceAccess(access.accessToken);
    return replacement.ok ? await sendWith(replacement.accessToken) : replacement;
  }

  async function readApi<Value>(
    path: string,
    schema: z.ZodType<Value>,
  ): Promise<ReadResult<Value>> {
    const reply = await callApi("GET", path);
    if (!reply.ok) {
      return reply;
    }
    const { status, body } = reply;
    if (!isSuccess(status)) {
      return { ok: false, error: statusError(status, body) };
    }
    const parsed = schema.safeParse(body);
    return parsed.success
      ? { ok: true, value: parsed.data }
      : { ok: false, error: { kind: "unexpected-reply", status } };
  }

  async function sendCommand(
    command: "play" | "pause",
    { deviceId }: DeviceTarget,
    body?: object,
  ): Promise<CommandResult> {
    const query =
      deviceId === undefined ? "" : `?${new URLSearchParams({ device_id: deviceId }).toString()}`;
    const reply = await callApi("PUT", `/me/player/${command}${query}`, body);
    if (!reply.ok) {
      return reply;
    }
    if (isSuccess(reply.status)) {
      return { ok: true };
    }
    const error = statusError(reply.status, reply.body);
    return { ok: false, error: error.kind === "not-found" ? { kind: "no-active-device" } : error };
  }

  async function readPages<Item>(
    path: string,
    pageSchema: z.ZodType<{ total: number; items: Item[] }>,
    maxItems: number,
  ): Promise<ReadResult<Item[]>> {
    const items: Item[] = [];
    let offset = 0;
    let total = 0;
    do {
      const page = await readApi(`${path}?limit=${itemsPerPage}&offset=${offset}`, pageSchema);
      if (!page.ok) {
        return page;
      }
      items.push(...page.value.items);
      offset += itemsPerPage;
      total = page.value.total;
    } while (offset < Math.min(total, maxItems));
    return { ok: true, value: items };
  }

  return {
    startSignIn,
    finishSignIn,
    signOut,
    play: ({ playlistUri, trackUri, positionMs, ...target }: PlayCommand) =>
      sendCommand("play", target, {
        context_uri: playlistUri,
        offset: { uri: trackUri },
        position_ms: positionMs,
      }),
    resume: (target: DeviceTarget = {}) => sendCommand("play", target),
    pause: (target: DeviceTarget = {}) => sendCommand("pause", target),
    readPlayback: () => readApi("/me/player", playbackSchema),
    async listDevices(): Promise<ReadResult<Device[]>> {
      const reply = await readApi("/me/player/devices", devicesSchema);
      return reply.ok ? { ok: true, value: reply.value.devices } : reply;
    },
    listPlaylists: (maxPlaylists = Infinity): Promise<ReadResult<Playlist[]>> =>
      readPages("/me/playlists", playlistPageSchema, maxPlaylists),
    listPlaylistSongs: (playlistId: string, maxSongs = Infinity): Promise<ReadResult<Song[]>> =>
      readPages(`/playlists/${encodeURIComponent(playlistId)}/items`, songPageSchema, maxSongs),
  };
}
