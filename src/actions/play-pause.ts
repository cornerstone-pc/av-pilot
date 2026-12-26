import streamDeck, { action, SingletonAction, type KeyDownEvent } from "@elgato/streamdeck";
import type { SpotifyClients } from "../config/spotify-clients";
import { createPlayPauseKeys, type KeyPort } from "./play-pause-keys";

const logger = streamDeck.logger.createScope("Play or Pause");

function logCommandFailure(error: unknown): void {
  logger.error("Stream Deck command failed", error);
}

function createKeyPort(key: KeyDownEvent["action"]): KeyPort {
  return {
    showOk: () => void key.showOk().catch(logCommandFailure),
    showAlert: () => void key.showAlert().catch(logCommandFailure),
  };
}

@action({ UUID: "com.cornerstone-pc.av-pilot.play-pause" })
export class PlayPauseAction extends SingletonAction {
  readonly #keys: ReturnType<typeof createPlayPauseKeys>;

  constructor(clients: SpotifyClients, reportSignedOut: () => void) {
    super();
    this.#keys = createPlayPauseKeys({
      clients,
      reportFailure: (failure) => logger.error("Play or Pause failed", failure),
      reportSignedOut,
    });
  }

  override async onKeyDown(ev: KeyDownEvent): Promise<void> {
    await this.#keys.press(createKeyPort(ev.action), ev.payload.settings);
  }
}
