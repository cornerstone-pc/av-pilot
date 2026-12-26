import type { SpotifyClient, SpotifyClients } from "../config/spotify-clients";
import { listPlaylistTracks } from "../config/spotify-playlist-songs";
import type { InvalidSettings } from "./parse-settings";
import {
  parsePlayAtTimestampSettings,
  type PlayAtTimestampSettings,
} from "./play-at-timestamp-settings";

export type KeyPort = { showOk: () => void; showAlert: () => void };

type PlayResult = Awaited<ReturnType<SpotifyClient["play"]>>;

type PlayAtTimestampError =
  | InvalidSettings
  | Extract<PlayResult, { ok: false }>["error"]
  | { kind: "no-songs" }
  | { kind: "unknown-device" }
  | { kind: "failed"; reason: string };

type SongResult =
  | { ok: true; song: { trackUri: string; positionMs: number } }
  | { ok: false; error: PlayAtTimestampError };

type PlayAtTimestampResult = { ok: true } | { ok: false; error: PlayAtTimestampError };

export type PlayAtTimestampFailure = {
  error: PlayAtTimestampError;
  settings?: PlayAtTimestampSettings;
};

type PlayAtTimestampOptions = {
  clients: Pick<SpotifyClients, "get">;
  reportFailure: (failure: PlayAtTimestampFailure) => void;
  reportSignedOut: () => void;
  random?: () => number;
};

export function createPlayAtTimestampKeys({
  clients,
  reportFailure,
  reportSignedOut,
  random = Math.random,
}: PlayAtTimestampOptions) {
  async function chooseSong(
    client: SpotifyClient,
    settings: PlayAtTimestampSettings,
  ): Promise<SongResult> {
    if (settings.songChoice !== "random-song") {
      const { trackUri, positionMs } = settings;
      return { ok: true, song: { trackUri, positionMs } };
    }
    const tracks = await listPlaylistTracks(client, settings.playlistUri);
    if (!tracks.ok) {
      return tracks;
    }
    const track = tracks.value[Math.floor(random() * tracks.value.length)];
    if (track === undefined) {
      return { ok: false, error: { kind: "no-songs" } };
    }
    const positionMs = settings.startTimesMs[track.uri] ?? 0;
    return { ok: true, song: { trackUri: track.uri, positionMs } };
  }

  async function play(settings: PlayAtTimestampSettings): Promise<PlayAtTimestampResult> {
    const { device, playlistUri, playbackDeviceId } = settings;
    const client = clients.get(device);
    if (client === undefined) {
      return { ok: false, error: { kind: "unknown-device" } };
    }
    try {
      const choice = await chooseSong(client, settings);
      return choice.ok
        ? await client.play({ ...choice.song, playlistUri, deviceId: playbackDeviceId })
        : choice;
    } catch (error) {
      return { ok: false, error: { kind: "failed", reason: String(error) } };
    }
  }

  return {
    async press(port: KeyPort, settings: unknown): Promise<void> {
      const parsed = parsePlayAtTimestampSettings(settings);
      const result = parsed.ok ? await play(parsed.settings) : parsed;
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
