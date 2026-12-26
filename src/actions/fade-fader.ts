import streamDeck, { action, SingletonAction, type KeyDownEvent } from "@elgato/streamdeck";
import { createX32Client } from "../devices/x32";
import { createFadeFaderKeys, type KeyPort } from "./fade-fader-keys";
import type { X32Profile } from "./x32-clients";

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
  readonly #keys = createFadeFaderKeys(createX32Client, (failure) =>
    logger.error("Fade fader failed", failure),
  );

  setProfiles(profiles: X32Profile[]): void {
    this.#keys.setProfiles(profiles);
  }

  override onKeyDown(ev: KeyDownEvent): void {
    this.#keys.press(createKeyPort(ev.action), ev.payload.settings);
  }
}
