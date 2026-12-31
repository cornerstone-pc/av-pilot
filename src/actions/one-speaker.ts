import streamDeck, {
  action,
  SingletonAction,
  type DidReceiveSettingsEvent,
  type KeyDownEvent,
  type WillAppearEvent,
  type WillDisappearEvent,
} from "@elgato/streamdeck";
import type { OneSpeaker } from "../config/one-speaker";
import { createOneSpeakerKeys, type KeyPort, type OneSpeakerKeys } from "./one-speaker-keys";
import type { X32Clients } from "./x32-clients";

const logger = streamDeck.logger.createScope("One speaker");

function logCommandFailure(error: unknown): void {
  logger.error("Stream Deck command failed", error);
}

function createKeyPort(key: KeyDownEvent["action"]): KeyPort {
  return {
    showSwitch: (isOn) =>
      void key
        .setImage(`imgs/actions/one-speaker/${isOn ? "on" : "off"}.png`)
        .catch(logCommandFailure),
    showAlert: () => void key.showAlert().catch(logCommandFailure),
  };
}

@action({ UUID: "com.cornerstone-pc.av-pilot.one-speaker" })
export class OneSpeakerAction extends SingletonAction {
  readonly #keys: OneSpeakerKeys;

  constructor(clients: X32Clients, oneSpeaker: OneSpeaker) {
    super();
    this.#keys = createOneSpeakerKeys(clients, oneSpeaker, (failure) =>
      logger.error("One speaker failed", failure),
    );
  }

  async showKeys(): Promise<void> {
    await this.#keys.showKeys();
  }

  override async onWillAppear({ action: key, payload }: WillAppearEvent): Promise<void> {
    if (key.isKey()) {
      await this.#keys.show(key.id, createKeyPort(key), payload.settings);
    }
  }

  override async onDidReceiveSettings({
    action: key,
    payload,
  }: DidReceiveSettingsEvent): Promise<void> {
    if (key.isKey()) {
      await this.#keys.change(key.id, createKeyPort(key), payload.settings);
    }
  }

  override onWillDisappear(ev: WillDisappearEvent): void {
    this.#keys.hide(ev.action.id);
  }

  override async onKeyDown(ev: KeyDownEvent): Promise<void> {
    await this.#keys.press(createKeyPort(ev.action), ev.payload.settings);
  }
}
