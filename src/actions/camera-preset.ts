import streamDeck, {
  action,
  SingletonAction,
  type KeyDownEvent,
  type KeyUpEvent,
  type WillDisappearEvent,
} from "@elgato/streamdeck";
import type { CameraClients } from "./camera-clients";
import { recallPresetActionId, savePresetActionId } from "./camera-preset-settings";
import { createCameraPresets, type KeyPort, type PresetFailure } from "./camera-presets";
import { createSavePresetKeys } from "./save-preset-keys";

const logger = streamDeck.logger.createScope("Camera preset");

function reportFailure(failure: PresetFailure): void {
  logger.error("Camera preset failed", failure);
}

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
  readonly #presets: ReturnType<typeof createCameraPresets>;

  constructor(cameras: CameraClients) {
    super();
    this.#presets = createCameraPresets("recallPreset", { cameras, reportFailure });
  }

  override async onKeyDown(ev: KeyDownEvent): Promise<void> {
    await this.#presets.run(createKeyPort(ev.action), ev.payload.settings);
  }
}

@action({ UUID: savePresetActionId })
export class SavePresetAction extends SingletonAction {
  readonly #keys: ReturnType<typeof createSavePresetKeys>;

  constructor(cameras: CameraClients) {
    super();
    this.#keys = createSavePresetKeys({ cameras, reportFailure });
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
