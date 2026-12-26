import {
  SingletonAction,
  type DidReceiveSettingsEvent,
  type KeyDownEvent,
  type WillAppearEvent,
  type WillDisappearEvent,
} from "@elgato/streamdeck";
import type { KeyPort, MuteKeys } from "./mute-keys";
import type { X32Profile } from "./x32-clients";

type LogError = (message: string, error: unknown) => void;

export abstract class MuteAction extends SingletonAction {
  readonly #keys: MuteKeys;
  readonly #logError: LogError;

  constructor(keys: MuteKeys, logError: LogError) {
    super();
    this.#keys = keys;
    this.#logError = logError;
  }

  async setProfiles(profiles: X32Profile[]): Promise<void> {
    await this.#keys.setProfiles(profiles);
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
      setState: (state) => void key.setState(state).catch(logCommandFailure),
      showAlert: () => void key.showAlert().catch(logCommandFailure),
    };
  }

  async #show({ action: key, payload }: WillAppearEvent | DidReceiveSettingsEvent): Promise<void> {
    if (key.isKey()) {
      await this.#keys.show(key.id, this.#createKeyPort(key), payload.settings);
    }
  }
}
