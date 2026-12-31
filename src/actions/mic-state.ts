import streamDeck, { action, SingletonAction, type KeyDownEvent } from "@elgato/streamdeck";
import type { OneSpeaker } from "../config/one-speaker";
import { createMicStateKeys, type KeyPort, type MicStateKeys } from "./mic-state-keys";
import type { X32Clients } from "./x32-clients";

const logger = streamDeck.logger.createScope("Mic state");

function logCommandFailure(error: unknown): void {
  logger.error("Stream Deck command failed", error);
}

function createKeyPort(key: KeyDownEvent["action"]): KeyPort {
  return {
    showOk: () => void key.showOk().catch(logCommandFailure),
    showAlert: () => void key.showAlert().catch(logCommandFailure),
  };
}

@action({ UUID: "com.cornerstone-pc.av-pilot.mic-state" })
export class MicStateAction extends SingletonAction {
  readonly #keys: MicStateKeys;

  constructor(clients: X32Clients, oneSpeaker: OneSpeaker) {
    super();
    this.#keys = createMicStateKeys(clients, oneSpeaker, (failure) =>
      logger.error("Mic state failed", failure),
    );
  }

  override async onKeyDown(ev: KeyDownEvent): Promise<void> {
    await this.#keys.press(createKeyPort(ev.action), ev.payload.settings);
  }
}
