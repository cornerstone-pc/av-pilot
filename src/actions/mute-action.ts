import {
  SingletonAction,
  type DidReceiveSettingsEvent,
  type KeyDownEvent,
  type WillAppearEvent,
  type WillDisappearEvent,
} from "@elgato/streamdeck";
import type { KeyPort, MuteKeys, MuteState } from "./mute-keys";

type LogError = (message: string, error: unknown) => void;

type MuteImages = Record<MuteState, string>;

export abstract class MuteAction extends SingletonAction {
  readonly #keys: MuteKeys;
  readonly #images: MuteImages;
  readonly #logError: LogError;

  constructor(keys: MuteKeys, images: MuteImages, logError: LogError) {
    super();
    this.#keys = keys;
    this.#images = images;
    this.#logError = logError;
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
    await this.#keys.press(this.#createKeyPort(ev.action), ev.payload.settings);
  }

  #createKeyPort(key: KeyDownEvent["action"]): KeyPort {
    const logCommandFailure = (error: unknown): void =>
      this.#logError("Stream Deck command failed", error);
    return {
      setState: (state) => void key.setImage(this.#images[state]).catch(logCommandFailure),
      showAlert: () => void key.showAlert().catch(logCommandFailure),
    };
  }

  async #show({ action: key, payload }: WillAppearEvent | DidReceiveSettingsEvent): Promise<void> {
    if (key.isKey()) {
      await this.#keys.show(key.id, this.#createKeyPort(key), payload.settings);
    }
  }
}
