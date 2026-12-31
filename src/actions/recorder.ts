import streamDeck, {
  action,
  SingletonAction,
  type DidReceiveSettingsEvent,
  type KeyDownEvent,
  type WillAppearEvent,
  type WillDisappearEvent,
} from "@elgato/streamdeck";
import {
  createRecorderKeys,
  type KeyPort,
  type RecorderImage,
  type RecorderKeys,
} from "./recorder-keys";
import type { X32Clients } from "./x32-clients";

const logger = streamDeck.logger.createScope("Recorder");

const images: Record<RecorderImage, string> = {
  0: "imgs/actions/recorder/idle.png",
  1: "imgs/actions/recorder/recording.png",
};

function logCommandFailure(error: unknown): void {
  logger.error("Stream Deck command failed", error);
}

function createKeyPort(key: KeyDownEvent["action"]): KeyPort {
  return {
    setState: (state) => void key.setImage(images[state]).catch(logCommandFailure),
    setTitle: (title) => void key.setTitle(title).catch(logCommandFailure),
    showAlert: () => void key.showAlert().catch(logCommandFailure),
  };
}

@action({ UUID: "com.cornerstone-pc.av-pilot.recorder" })
export class RecorderAction extends SingletonAction {
  readonly #keys: RecorderKeys;

  constructor(clients: X32Clients) {
    super();
    this.#keys = createRecorderKeys({
      clients,
      reportFailure: (failure) => logger.error("Recorder failed", failure),
    });
  }

  async readConsoles(): Promise<void> {
    await this.#keys.readConsoles();
  }

  override async onWillAppear(ev: WillAppearEvent): Promise<void> {
    await this.#show(ev);
  }

  override async onDidReceiveSettings(ev: DidReceiveSettingsEvent): Promise<void> {
    await this.#show(ev);
  }

  override onWillDisappear(ev: WillDisappearEvent): void {
    this.#keys.hide(ev.action.id);
  }

  override async onKeyDown(ev: KeyDownEvent): Promise<void> {
    await this.#keys.press(createKeyPort(ev.action), ev.payload.settings);
  }

  async #show({ action: key, payload }: WillAppearEvent | DidReceiveSettingsEvent): Promise<void> {
    if (key.isKey()) {
      await this.#keys.show(key.id, createKeyPort(key), payload.settings);
    }
  }
}
