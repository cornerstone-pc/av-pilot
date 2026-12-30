import { setTimeout as delay } from "node:timers/promises";
import type { z } from "zod";
import { createQueue } from "../config/queue";
import type { createObsClient, obsProfileSchema } from "../devices/obs";
import type { CameraClients, SendError } from "./camera-clients";
import type { KeyPort } from "./camera-presets";
import type { InvalidSettings } from "./parse-settings";
import { parseStreamViewSettings, type StreamViewSettings } from "./stream-view-settings";

export type ObsProfile = z.infer<typeof obsProfileSchema>;

type SceneClient = Pick<ReturnType<typeof createObsClient>, "setScene">;

type SceneResult =
  Awaited<ReturnType<SceneClient["setScene"]>> | { ok: false; error: { kind: "unknown-device" } };

type StepError = SendError | Extract<SceneResult, { ok: false }>["error"];

export type StreamViewFailure =
  | { step: "settings"; error: InvalidSettings }
  | { step: "cover-scene" | "preset" | "scene"; error: StepError; settings: StreamViewSettings };

type CameraMove = {
  preset: number;
  endsAtMs: number;
  recall: Promise<boolean>;
  isAnswered: boolean;
};

type StreamViewOptions = {
  cameras: Pick<CameraClients, "send" | "lastPreset">;
  openObs: (address: { host: string; port: number; password: string }) => SceneClient;
  reportFailure: (failure: StreamViewFailure) => void;
  coverSceneLimitMs?: number;
};

export function createStreamViewKeys({
  cameras,
  openObs,
  reportFailure,
  coverSceneLimitMs = 300,
}: StreamViewOptions) {
  let profiles: ObsProfile[] = [];
  const latestPresses = new Map<string, symbol>();
  const sceneQueues = new Map<string, ReturnType<typeof createQueue>>();
  const cameraMoves = new Map<string, CameraMove>();

  function runningMoveOf(camera: string, preset: number): CameraMove | undefined {
    const move = cameraMoves.get(camera);
    if (move?.preset !== preset || performance.now() >= move.endsAtMs) {
      return undefined;
    }
    return move.isAnswered && cameras.lastPreset(camera) !== preset ? undefined : move;
  }

  function startMove(camera: string, move: Omit<CameraMove, "isAnswered">): void {
    const startedMove = { ...move, isAnswered: false };
    cameraMoves.set(camera, startedMove);
    void move.recall.then(() => {
      startedMove.isAnswered = true;
    });
  }

  function sceneQueueOf(device: string): ReturnType<typeof createQueue> {
    const queue = sceneQueues.get(device) ?? createQueue();
    sceneQueues.set(device, queue);
    return queue;
  }

  async function sendScene(device: string, sceneName: string): Promise<SceneResult> {
    const profile = profiles.find(({ name }) => name === device);
    if (profile === undefined) {
      return { ok: false, error: { kind: "unknown-device" } };
    }
    const { host, port, password } = profile;
    return await openObs({ host, port, password }).setScene(sceneName);
  }

  async function run(port: KeyPort, settings: StreamViewSettings): Promise<void> {
    const { device, scene, camera, preset, coverScene, coverSeconds } = settings;
    const press = Symbol(device);
    const enqueueScene = sceneQueueOf(device);
    const steps: Promise<boolean>[] = [];
    latestPresses.set(device, press);

    function isLatest(): boolean {
      return latestPresses.get(device) === press;
    }

    async function check(
      step: "cover-scene" | "preset" | "scene",
      command: Promise<SceneResult | { ok: false; error: SendError }>,
    ): Promise<boolean> {
      const result = await command;
      if (!result.ok) {
        reportFailure({ step, error: result.error, settings });
      }
      return result.ok;
    }

    function showScene(step: "cover-scene" | "scene", sceneName: string): Promise<boolean> {
      return check(
        step,
        enqueueScene(async () => (isLatest() ? await sendScene(device, sceneName) : { ok: true })),
      );
    }

    const runningMove =
      camera === undefined || preset === undefined ? undefined : runningMoveOf(camera, preset);
    if (runningMove !== undefined) {
      steps.push(runningMove.recall);
      await delay(runningMove.endsAtMs - performance.now());
    } else if (
      camera !== undefined &&
      preset !== undefined &&
      cameras.lastPreset(camera) !== preset
    ) {
      if (coverScene !== undefined) {
        const coverSceneShown = showScene("cover-scene", coverScene);
        steps.push(coverSceneShown);
        await Promise.race([coverSceneShown, delay(coverSceneLimitMs)]);
      }
      if (isLatest()) {
        const coverMs = coverScene === undefined ? 0 : coverSeconds * 1000;
        const recall = check("preset", cameras.send("recallPreset", { device: camera, preset }));
        startMove(camera, { preset, endsAtMs: performance.now() + coverMs, recall });
        steps.push(recall);
        await delay(coverMs);
      }
    }
    steps.push(showScene("scene", scene));
    const outcomes = await Promise.all(steps);
    if (!isLatest()) {
      return;
    }
    if (outcomes.every((isDone) => isDone)) {
      port.showOk();
    } else {
      port.showAlert();
    }
  }

  return {
    setProfiles(nextProfiles: ObsProfile[]): void {
      profiles = nextProfiles;
    },
    async press(port: KeyPort, settings: unknown): Promise<void> {
      const parsed = parseStreamViewSettings(settings);
      if (parsed.ok) {
        await run(port, parsed.settings);
        return;
      }
      port.showAlert();
      reportFailure({ step: "settings", error: parsed.error });
    },
  };
}
