import type { SpotifyClient, SpotifyClients } from "../config/spotify-clients";
import type { InvalidSettings } from "./parse-settings";
import { parsePlayPauseSettings, type PlayPauseSettings } from "./play-pause-settings";

export type KeyPort = { showOk: () => void; showAlert: () => void };

type PlayerFailure = Extract<Awaited<ReturnType<SpotifyClient["pause"]>>, { ok: false }>;

type PlayerCommand = "play" | "pause";

type CommandChoice = { ok: true; command: PlayerCommand } | PlayerFailure;

type PlayPauseError =
  | InvalidSettings
  | PlayerFailure["error"]
  | { kind: "unknown-device" }
  | { kind: "failed"; reason: string };

type PlayPauseResult = { ok: true } | { ok: false; error: PlayPauseError };

export type PlayPauseFailure = { error: PlayPauseError; settings?: PlayPauseSettings };

type PlayPauseOptions = {
  clients: Pick<SpotifyClients, "get">;
  reportFailure: (failure: PlayPauseFailure) => void;
  reportSignedOut: () => void;
};

async function chooseCommand(
  client: SpotifyClient,
  mode: PlayPauseSettings["mode"],
): Promise<CommandChoice> {
  if (mode !== "toggle") {
    return { ok: true, command: mode };
  }
  const playback = await client.readPlayback();
  if (!playback.ok) {
    return playback;
  }
  return { ok: true, command: playback.value?.isPlaying ? "pause" : "play" };
}

async function isAlreadyDone(
  client: SpotifyClient,
  command: PlayerCommand,
  error: PlayerFailure["error"],
): Promise<boolean> {
  if (error.kind === "no-active-device") {
    return command === "pause";
  }
  if (error.kind !== "forbidden" || error.reason === "PREMIUM_REQUIRED") {
    return false;
  }
  const playback = await client.readPlayback();
  return playback.ok && (playback.value?.isPlaying ?? false) === (command === "play");
}

async function sendMode(
  client: SpotifyClient,
  mode: PlayPauseSettings["mode"],
): Promise<PlayPauseResult> {
  const chosen = await chooseCommand(client, mode);
  if (!chosen.ok) {
    return chosen;
  }
  const { command } = chosen;
  const sent = command === "play" ? await client.resume() : await client.pause();
  return sent.ok || (await isAlreadyDone(client, command, sent.error)) ? { ok: true } : sent;
}

export function createPlayPauseKeys({ clients, reportFailure, reportSignedOut }: PlayPauseOptions) {
  async function run({ device, mode }: PlayPauseSettings): Promise<PlayPauseResult> {
    const client = clients.get(device);
    if (client === undefined) {
      return { ok: false, error: { kind: "unknown-device" } };
    }
    try {
      return await sendMode(client, mode);
    } catch (error) {
      return { ok: false, error: { kind: "failed", reason: String(error) } };
    }
  }

  return {
    async press(port: KeyPort, settings: unknown): Promise<void> {
      const parsed = parsePlayPauseSettings(settings);
      const result = parsed.ok ? await run(parsed.settings) : parsed;
      if (result.ok) {
        port.showOk();
        return;
      }
      const { error } = result;
      port.showAlert();
      reportFailure({ error, settings: parsed.ok ? parsed.settings : undefined });
      if (error.kind === "sign-in-ended" || error.kind === "not-signed-in") {
        reportSignedOut();
      }
    },
  };
}
