import streamDeck, {
  action,
  SingletonAction,
  type KeyDownEvent,
  type KeyUpEvent,
  type WillDisappearEvent,
} from "@elgato/streamdeck";
import { createPtzOpticsClient } from "../devices/ptzoptics";
import { recallPresetActionId, savePresetActionId } from "./camera-preset-settings";
import {
  createCameraPresets,
  type CameraPresetOptions,
  type CameraProfile,
  type KeyPort,
} from "./camera-presets";
import { createSavePresetKeys } from "./save-preset-keys";

const logger = streamDeck.logger.createScope("Camera preset");

const presetOptions: CameraPresetOptions = {
  openClient: createPtzOpticsClient,
  reportFailure: (failure) => logger.error("Camera preset failed", failure),
};

function logCommandFailure(error: unknown): void {
  logger.error("Stream Deck command failed", error);
}

function createKeyPort(key: KeyDownEvent["action"]): KeyPort {
  return {
    showOk: () => void key.showOk().catch(logCommandFailure),
    showAlert: () => void key.showAlert().catch(logCommandFailure),
  };
}

@action({ UUID: recallPresetActionId })
export class RecallPresetAction extends SingletonAction {
  readonly #presets = createCameraPresets("recallPreset", presetOptions);

  setProfiles(profiles: CameraProfile[]): void {
    this.#presets.setProfiles(profiles);
  }

  override async onKeyDown(ev: KeyDownEvent): Promise<void> {
    await this.#presets.run(createKeyPort(ev.action), ev.payload.settings);
  }
}

@action({ UUID: savePresetActionId })
export class SavePresetAction extends SingletonAction {
  readonly #keys = createSavePresetKeys(presetOptions);

  setProfiles(profiles: CameraProfile[]): void {
    this.#keys.setProfiles(profiles);
  }

  override onKeyDown(ev: KeyDownEvent): void {
    this.#keys.press(ev.action.id, createKeyPort(ev.action), ev.payload.settings);
  }

  override onKeyUp(ev: KeyUpEvent): void {
    this.#keys.release(ev.action.id, createKeyPort(ev.action));
  }

  override onWillDisappear(ev: WillDisappearEvent): void {
    this.#keys.hide(ev.action.id);
  }
}
