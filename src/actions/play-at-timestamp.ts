import streamDeck, { action, SingletonAction, type KeyDownEvent } from "@elgato/streamdeck";
import type { SpotifyClients } from "../config/spotify-clients";
import { createPlayAtTimestampKeys, type KeyPort } from "./play-at-timestamp-keys";

const logger = streamDeck.logger.createScope("Play at Timestamp");

function logCommandFailure(error: unknown): void {
  logger.error("Stream Deck command failed", error);
}

function createKeyPort(key: KeyDownEvent["action"]): KeyPort {
  return {
    showOk: () => void key.showOk().catch(logCommandFailure),
    showAlert: () => void key.showAlert().catch(logCommandFailure),
  };
}

@action({ UUID: "com.cornerstone-pc.av-pilot.play-at-timestamp" })
export class PlayAtTimestampAction extends SingletonAction {
  readonly #keys: ReturnType<typeof createPlayAtTimestampKeys>;

  constructor(clients: SpotifyClients, reportSignedOut: () => void) {
    super();
    this.#keys = createPlayAtTimestampKeys({
      clients,
      reportFailure: (failure) => logger.error("Play at Timestamp failed", failure),
      reportSignedOut,
    });
  }

  override async onKeyDown(ev: KeyDownEvent): Promise<void> {
    await this.#keys.press(createKeyPort(ev.action), ev.payload.settings);
  }
}
