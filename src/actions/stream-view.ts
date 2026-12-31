import streamDeck, { action, SingletonAction, type KeyDownEvent } from "@elgato/streamdeck";
import { createObsClient } from "../devices/obs";
import type { CameraClients } from "./camera-clients";
import type { KeyPort } from "./camera-presets";
import { createStreamViewKeys, type MoveReport, type ObsProfile } from "./stream-view-keys";

const logger = streamDeck.logger.createScope("Stream View");

function logCommandFailure(error: unknown): void {
  logger.error("Stream Deck command failed", error);
}

function logMove(report: MoveReport): void {
  const { camera, preset, cause, ackMs, completionMs, firstPositionChangeMs, endMs } = report;
  const roundedMs = (ms: number | undefined) => (ms === undefined ? null : Math.round(ms));
  logger.info("Camera move ended", {
    camera,
    preset,
    cause,
    ackMs: roundedMs(ackMs),
    completionMs: roundedMs(completionMs),
    firstPositionChangeMs: roundedMs(firstPositionChangeMs),
    endMs: roundedMs(endMs),
  });
}

function createKeyPort(key: KeyDownEvent["action"]): KeyPort {
  return {
    showOk: () => void key.showOk().catch(logCommandFailure),
    showAlert: () => void key.showAlert().catch(logCommandFailure),
  };
}

@action({ UUID: "com.cornerstone-pc.av-pilot.stream-view" })
export class StreamViewAction extends SingletonAction {
  readonly #keys: ReturnType<typeof createStreamViewKeys>;

  constructor(cameras: CameraClients) {
    super();
    this.#keys = createStreamViewKeys({
      cameras,
      openObs: createObsClient,
      reportFailure: (failure) => logger.error("Stream View failed", failure),
      reportMove: logMove,
    });
  }

  setProfiles(profiles: ObsProfile[]): void {
    this.#keys.setProfiles(profiles);
  }

  override async onKeyDown(ev: KeyDownEvent): Promise<void> {
    await this.#keys.press(createKeyPort(ev.action), ev.payload.settings);
  }
}
