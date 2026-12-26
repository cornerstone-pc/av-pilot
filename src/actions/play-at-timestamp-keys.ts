import type { SpotifyClient, SpotifyClients } from "../config/spotify-clients";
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
  | { kind: "unknown-device" }
  | { kind: "failed"; reason: string };

type PlayAtTimestampResult = { ok: true } | { ok: false; error: PlayAtTimestampError };

export type PlayAtTimestampFailure = {
  error: PlayAtTimestampError;
  settings?: PlayAtTimestampSettings;
};

type PlayAtTimestampOptions = {
  clients: Pick<SpotifyClients, "get">;
  reportFailure: (failure: PlayAtTimestampFailure) => void;
  reportSignedOut: () => void;
};

export function createPlayAtTimestampKeys({
  clients,
  reportFailure,
  reportSignedOut,
}: PlayAtTimestampOptions) {
  async function play({
    device,
    playbackDeviceId,
    ...song
  }: PlayAtTimestampSettings): Promise<PlayAtTimestampResult> {
    const client = clients.get(device);
    if (client === undefined) {
      return { ok: false, error: { kind: "unknown-device" } };
    }
    try {
      return await client.play({ ...song, deviceId: playbackDeviceId });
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
