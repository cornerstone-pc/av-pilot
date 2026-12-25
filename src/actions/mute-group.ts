import streamDeck, {
  action,
  SingletonAction,
  type DidReceiveSettingsEvent,
  type KeyDownEvent,
  type WillAppearEvent,
  type WillDisappearEvent,
} from "@elgato/streamdeck";
import { createX32Client } from "../devices/x32";
import { createMuteGroupKeys, type KeyPort } from "./mute-group-keys";
import type { X32Profile } from "./x32-clients";

const logger = streamDeck.logger.createScope("Mute group");

function logCommandFailure(error: unknown): void {
  logger.error("Stream Deck command failed", error);
}

function createKeyPort(key: KeyDownEvent["action"]): KeyPort {
  return {
    setState: (state) => void key.setState(state).catch(logCommandFailure),
    showAlert: () => void key.showAlert().catch(logCommandFailure),
  };
}

@action({ UUID: "com.cornerstone-pc.av-pilot.mute-group" })
export class MuteGroupAction extends SingletonAction {
  readonly #keys = createMuteGroupKeys(createX32Client, (failure) =>
    logger.error("Mute group failed", failure),
  );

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
    await this.#keys.press(createKeyPort(ev.action), ev.payload.settings);
  }

  async #show({ action: key, payload }: WillAppearEvent | DidReceiveSettingsEvent): Promise<void> {
    if (key.isKey()) {
      await this.#keys.show(key.id, createKeyPort(key), payload.settings);
    }
  }
}
