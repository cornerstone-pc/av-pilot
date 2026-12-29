import streamDeck, { action, SingletonAction, type KeyDownEvent } from "@elgato/streamdeck";
import { createFadeFaderKeys, type FadeFaderKeys, type KeyPort } from "./fade-fader-keys";
import type { X32Clients } from "./x32-clients";

const logger = streamDeck.logger.createScope("Fade fader");

function logCommandFailure(error: unknown): void {
  logger.error("Stream Deck command failed", error);
}

function createKeyPort(key: KeyDownEvent["action"]): KeyPort {
  return {
    showOk: () => void key.showOk().catch(logCommandFailure),
    showAlert: () => void key.showAlert().catch(logCommandFailure),
  };
}

@action({ UUID: "com.cornerstone-pc.av-pilot.fade-fader" })
export class FadeFaderAction extends SingletonAction {
  readonly #keys: FadeFaderKeys;

  constructor(clients: X32Clients) {
    super();
    this.#keys = createFadeFaderKeys(clients, (failure) =>
      logger.error("Fade fader failed", failure),
    );
  }

  override onKeyDown(ev: KeyDownEvent): void {
    this.#keys.press(createKeyPort(ev.action), ev.payload.settings);
  }
}
