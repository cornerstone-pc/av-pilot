import streamDeck, { action, SingletonAction, type KeyDownEvent } from "@elgato/streamdeck";
import { createRawOscKeys, type KeyPort, type RawOscKeys } from "./raw-osc-keys";
import type { X32Clients } from "./x32-clients";

const logger = streamDeck.logger.createScope("Raw OSC");

function logCommandFailure(error: unknown): void {
  logger.error("Stream Deck command failed", error);
}

function createKeyPort(key: KeyDownEvent["action"]): KeyPort {
  return {
    showOk: () => void key.showOk().catch(logCommandFailure),
    showAlert: () => void key.showAlert().catch(logCommandFailure),
  };
}

@action({ UUID: "com.cornerstone-pc.av-pilot.raw-osc" })
export class RawOscAction extends SingletonAction {
  readonly #keys: RawOscKeys;

  constructor(clients: X32Clients) {
    super();
    this.#keys = createRawOscKeys(clients, (failure) => logger.error("Raw OSC failed", failure));
  }

  override async onKeyDown(ev: KeyDownEvent): Promise<void> {
    await this.#keys.press(createKeyPort(ev.action), ev.payload.settings);
  }
}
