import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { once } from "node:events";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { createCameraClients } from "../../src/actions/camera-clients";
import {
  createStreamViewKeys,
  type MoveReport,
  type ObsProfile,
  type StreamViewFailure,
} from "../../src/actions/stream-view-keys";
import { createObsClient } from "../../src/devices/obs";
import { createPtzOpticsClient } from "../../src/devices/ptzoptics";
import { recordCameraKey } from "../fakes/camera-key";
import { startObsServer } from "../fakes/obs-server";
import { boundPort, startPtzOpticsServer } from "../fakes/ptzoptics-server";

const host = "127.0.0.1";
const device = "Booth OBS";
const camera = "Camera 1";
const password = "booth-password";
const scenes = ["worship", "preach", "outro", "black"];
const coverSeconds = 0.2;
const move = { device, scene: "preach", camera, preset: 3, coverScene: "black", coverSeconds };
const outro = { device, scene: "outro" };

function obsProfile(port: number, name = device): ObsProfile {
  return { kind: "obs", name, host, port, password };
}

function recallPacket(preset: number): string {
  return Buffer.from([0x81, 0x01, 0x04, 0x3f, 0x02, preset, 0xff]).toString("hex");
}

describe("createStreamViewKeys", () => {
  let obs: ReturnType<typeof startObsServer>;
  let ptz: Awaited<ReturnType<typeof startPtzOpticsServer>>;
  let cameras: ReturnType<typeof createCameraClients>;
  let failures: StreamViewFailure[];
  let moves: MoveReport[];
  let slowScene: { sceneName: string; delayMs: number } | undefined;
  let keys: ReturnType<typeof createStreamViewKeys>;

  beforeEach(async () => {
    obs = startObsServer({ scenes, password });
    ptz = await startPtzOpticsServer();
    failures = [];
    moves = [];
    slowScene = undefined;
    cameras = createCameraClients((address) =>
      createPtzOpticsClient({ ...address, timeoutMs: 500 }),
    );
    setCameraPort(ptz.tcpPort);
    keys = createStreamViewKeys({
      cameras,
      openObs(address) {
        const client = createObsClient({ ...address, timeoutMs: 500 });
        return {
          async setScene(sceneName) {
            if (sceneName === slowScene?.sceneName) {
              await delay(slowScene.delayMs);
            }
            return await client.setScene(sceneName);
          },
        };
      },
      reportFailure: (failure) => failures.push(failure),
      reportMove: (report) => moves.push(report),
      coverSceneLimitMs: 50,
    });
    keys.setProfiles([obsProfile(obs.port)]);
  });

  afterEach(async () => {
    await obs.stop();
    await ptz.stop();
  });

  function setCameraPort(port: number): void {
    cameras.setProfiles([{ kind: "ptzoptics", name: camera, host, port, protocol: "visca-tcp" }]);
  }

  async function restartCamera(options: Parameters<typeof startPtzOpticsServer>[0]): Promise<void> {
    await ptz.stop();
    ptz = await startPtzOpticsServer(options);
    setCameraPort(ptz.tcpPort);
  }

  async function press(settings: unknown): Promise<("ok" | "alert")[]> {
    const key = recordCameraKey();
    await keys.press(key.port, settings);
    return key.marks();
  }

  function shownScenes(): string[] {
    return obs.sceneChanges().map(({ sceneName }) => sceneName);
  }

  function sceneDelayMs(): number {
    const shownAtMs = obs.sceneChanges().at(-1)?.changedAtMs ?? Number.NaN;
    return shownAtMs - (ptz.log()[0]?.receivedAtMs ?? Number.NaN);
  }

  function packets(): string[] {
    return ptz
      .log()
      .filter(({ command }) => !command.kind.endsWith("-position-inquiry"))
      .map((entry) => ("raw" in entry ? entry.raw.toString("hex") : entry.url));
  }

  it("shows the cover scene, moves the camera, waits, then shows the scene", async () => {
    expect(await press(move)).toEqual(["ok"]);

    expect(shownScenes()).toEqual(["black", "preach"]);
    expect(packets()).toEqual([recallPacket(3)]);
    const [blackAtMs = 0, preachAtMs = 0] = obs.sceneChanges().map((change) => change.changedAtMs);
    const recalledAtMs = ptz.log()[0]?.receivedAtMs ?? 0;
    expect(recalledAtMs).toBeGreaterThan(blackAtMs);
    expect(preachAtMs - recalledAtMs).toBeGreaterThan(coverSeconds * 1000 - 20);
    expect(failures).toEqual([]);
  });

  it("shows the scene when the camera stops, before the max cover time", async () => {
    await restartCamera({ moveMs: 600 });

    expect(await press({ ...move, coverSeconds: 3 })).toEqual(["ok"]);
    expect(shownScenes()).toEqual(["black", "preach"]);
    expect(sceneDelayMs()).toBeGreaterThan(580);
    expect(sceneDelayMs()).toBeLessThan(1500);
  });

  it("reports the signals of each move", async () => {
    await restartCamera({ moveMs: 600 });
    await press({ ...move, coverSeconds: 3 });

    expect(moves).toEqual([
      {
        camera,
        preset: 3,
        cause: "completion",
        ackMs: expect.any(Number),
        completionMs: expect.any(Number),
        firstPositionChangeMs: expect.any(Number),
        endMs: expect.any(Number),
      },
    ]);
  });

  it("shows the scene at the max cover time when the camera gives no signal", async () => {
    await restartCamera({ moveMs: 100, completion: "never", answersPosition: false });

    expect(await press({ ...move, coverSeconds: 0.7 })).toEqual(["ok"]);
    expect(sceneDelayMs()).toBeGreaterThan(680);
    expect(sceneDelayMs()).toBeLessThan(900);
  });

  it("shows only the scene when the camera is at the preset", async () => {
    await cameras.send("recallPreset", { device: camera, preset: 3 });

    expect(await press(move)).toEqual(["ok"]);
    expect(shownScenes()).toEqual(["preach"]);
    expect(packets()).toEqual([recallPacket(3)]);
  });

  it.each([outro, { ...outro, camera, coverScene: "black" }])(
    "shows only the scene with no preset: %j",
    async (settings) => {
      expect(await press(settings)).toEqual(["ok"]);
      expect(shownScenes()).toEqual(["outro"]);
      expect(packets()).toEqual([]);
    },
  );

  it("moves the camera and shows the scene at once with no cover scene", async () => {
    const startedAtMs = performance.now();

    expect(await press({ ...move, coverScene: undefined, coverSeconds: 10 })).toEqual(["ok"]);
    expect(performance.now() - startedAtMs).toBeLessThan(1000);
    expect(shownScenes()).toEqual(["preach"]);
    expect(packets()).toEqual([recallPacket(3)]);
    expect(moves).toEqual([]);
  });

  it("moves the camera, waits, and tries the scene when OBS is stopped", async () => {
    await obs.stop();
    const startedAtMs = performance.now();

    expect(await press(move)).toEqual(["alert"]);
    expect(performance.now() - startedAtMs).toBeGreaterThan(coverSeconds * 1000 - 20);
    expect(packets()).toEqual([recallPacket(3)]);
    expect(failures.map(({ step, error }) => [step, error.kind])).toEqual([
      ["cover-scene", "connection-failed"],
      ["scene", "connection-failed"],
    ]);
  });

  it("moves the camera before an OBS that never answers reaches its time limit", async () => {
    const silent = createServer((connection) => connection.resume());
    silent.listen(0, host);
    await once(silent, "listening");
    keys.setProfiles([obsProfile(boundPort(silent.address()))]);
    const startedAtMs = performance.now();

    expect(await press(move)).toEqual(["alert"]);
    silent.close();
    expect((ptz.log()[0]?.receivedAtMs ?? Infinity) - startedAtMs).toBeLessThan(300);
    expect(failures.map(({ step, error }) => [step, error.kind])).toEqual([
      ["cover-scene", "timeout"],
      ["scene", "timeout"],
    ]);
  });

  it("shows the scene at once and the alert when the camera is stopped", async () => {
    await ptz.stop();
    const startedAtMs = performance.now();
    const stoppedMove = { ...move, coverSeconds: 3 };
    const marks = await press(stoppedMove);
    const pressMs = performance.now() - startedAtMs;
    ptz = await startPtzOpticsServer();

    expect(marks).toEqual(["alert"]);
    expect(pressMs).toBeLessThan(1000);
    expect(moves).toEqual([]);
    expect(shownScenes()).toEqual(["black", "preach"]);
    expect(failures).toEqual([
      {
        step: "preset",
        error: { kind: "connection-failed", reason: "ECONNREFUSED" },
        settings: stoppedMove,
      },
    ]);
  });

  it("drops the rest of an earlier press for the same OBS", async () => {
    const earlierKey = recordCameraKey();
    const earlier = keys.press(earlierKey.port, { ...move, scene: "worship", preset: 1 });
    await delay(100);

    expect(await press(move)).toEqual(["ok"]);
    await earlier;
    await delay(coverSeconds * 1000);
    expect(shownScenes()).toEqual(["black", "black", "preach"]);
    expect(packets()).toEqual([recallPacket(1), recallPacket(3)]);
    expect(earlierKey.marks()).toEqual([]);
    expect(failures).toEqual([]);
  });

  it("keeps the first move for a second press of the same key", async () => {
    const firstKey = recordCameraKey();
    const first = keys.press(firstKey.port, move);
    await delay(100);

    expect(await press(move)).toEqual(["ok"]);
    await first;
    expect(firstKey.marks()).toEqual([]);
    expect(shownScenes()).toEqual(["black", "preach"]);
    expect(packets()).toEqual([recallPacket(3)]);
    expect(sceneDelayMs()).toBeGreaterThan(coverSeconds * 1000 - 20);
    expect(sceneDelayMs()).toBeLessThan(coverSeconds * 1000 + 80);
  });

  it("shares the running move between a key with stale device names and the other keys", async () => {
    const firstKey = recordCameraKey();
    const first = keys.press(firstKey.port, { ...move, device: "Old OBS", camera: "Old camera" });
    await delay(100);

    expect(await press(move)).toEqual(["ok"]);
    await first;
    expect(firstKey.marks()).toEqual([]);
    expect(shownScenes()).toEqual(["black", "preach"]);
    expect(packets()).toEqual([recallPacket(3)]);
    expect(moves).toMatchObject([{ camera, preset: 3 }]);
    expect(failures).toEqual([]);
  });

  it("shows the scene of a second press when the running move ends", async () => {
    await restartCamera({ moveMs: 700 });
    const first = keys.press(recordCameraKey().port, { ...move, coverSeconds: 3 });
    await delay(300);

    expect(await press({ ...move, coverSeconds: 3 })).toEqual(["ok"]);
    await first;
    expect(shownScenes()).toEqual(["black", "preach"]);
    expect(packets()).toEqual([recallPacket(3)]);
    expect(sceneDelayMs()).toBeGreaterThan(680);
    expect(sceneDelayMs()).toBeLessThan(1600);
    expect(moves).toHaveLength(1);
  });

  it("shows the scene of a second key with the same preset after the first move", async () => {
    const first = keys.press(recordCameraKey().port, move);
    await delay(100);

    expect(await press({ ...move, scene: "worship", coverSeconds: 10 })).toEqual(["ok"]);
    await first;
    expect(shownScenes()).toEqual(["black", "worship"]);
    expect(packets()).toEqual([recallPacket(3)]);
    expect(sceneDelayMs()).toBeGreaterThan(coverSeconds * 1000 - 20);
    expect(sceneDelayMs()).toBeLessThan(coverSeconds * 1000 + 80);
  });

  it("shows the scene at once after the end of the move", async () => {
    await press(move);
    const startedAtMs = performance.now();

    expect(await press({ ...move, scene: "worship" })).toEqual(["ok"]);
    expect(performance.now() - startedAtMs).toBeLessThan(coverSeconds * 1000 - 50);
    expect(shownScenes()).toEqual(["black", "preach", "worship"]);
    expect(packets()).toEqual([recallPacket(3)]);
  });

  it("moves the camera back when another command moved it inside the cover time", async () => {
    const first = keys.press(recordCameraKey().port, move);
    await delay(100);
    await cameras.send("recallPreset", { device: camera, preset: 1 });

    expect(await press(move)).toEqual(["ok"]);
    await first;
    expect(packets()).toEqual([recallPacket(3), recallPacket(1), recallPacket(3)]);
    expect(shownScenes()).toEqual(["black", "black", "preach"]);
  });

  it("shows the alert on a second press when the camera never answers the first one", async () => {
    const silent = createServer((connection) => connection.resume());
    silent.listen(0, host);
    await once(silent, "listening");
    setCameraPort(boundPort(silent.address()));
    const first = keys.press(recordCameraKey().port, move);
    await delay(100);

    expect(await press(move)).toEqual(["alert"]);
    await first;
    silent.close();
    expect(shownScenes()).toEqual(["black", "preach"]);
    const [blackAtMs = 0, preachAtMs = 0] = obs.sceneChanges().map((change) => change.changedAtMs);
    expect(preachAtMs - blackAtMs).toBeLessThan(coverSeconds * 1000 + 150);
    expect(failures.map(({ step, error }) => [step, error.kind])).toEqual([["preset", "timeout"]]);
  });

  it("never shows a slow cover scene after the scene of a later press", async () => {
    slowScene = { sceneName: "black", delayMs: 100 };
    const earlier = keys.press(recordCameraKey().port, move);
    await delay(70);

    expect(await press(outro)).toEqual(["ok"]);
    await earlier;
    expect(shownScenes()).toEqual(["black", "outro"]);
  });

  it("does not move the camera for a press that a later press replaces first", async () => {
    slowScene = { sceneName: "black", delayMs: 40 };
    const earlier = keys.press(recordCameraKey().port, move);
    await delay(10);

    expect(await press(outro)).toEqual(["ok"]);
    await earlier;
    expect(packets()).toEqual([]);
    expect(obs.programScene()).toBe("outro");
  });

  it("does not drop a press for another OBS", async () => {
    const lobbyObs = startObsServer({ scenes, password });
    keys.setProfiles([obsProfile(obs.port), obsProfile(lobbyObs.port, "Lobby OBS")]);
    const boothPress = press(move);
    const lobbyMarks = await press({ ...outro, device: "Lobby OBS" });
    const boothMarks = await boothPress;
    const lobbyScene = lobbyObs.programScene();
    await lobbyObs.stop();

    expect([boothMarks, lobbyMarks]).toEqual([["ok"], ["ok"]]);
    expect([obs.programScene(), lobbyScene]).toEqual(["preach", "outro"]);
  });

  it.each<[string, object, StreamViewFailure["error"]]>([
    [
      "an unknown scene",
      { ...outro, scene: "lobby" },
      { kind: "unknown-scene", sceneName: "lobby" },
    ],
    ["a device with no profile", { ...outro, device: "Lobby OBS" }, { kind: "unknown-device" }],
  ])("shows the alert with %s", async (_case, settings, error) => {
    keys.setProfiles([obsProfile(obs.port), obsProfile(obs.port, "Youth OBS")]);
    expect(await press(settings)).toEqual(["alert"]);
    expect(failures).toMatchObject([{ step: "scene", error }]);
    expect(shownScenes()).toEqual([]);
  });

  it("shows the alert and sends nothing with invalid settings", async () => {
    expect(await press({ ...move, preset: 90 })).toEqual(["alert"]);
    expect(failures.map(({ step, error }) => [step, error.kind])).toEqual([
      ["settings", "invalid-settings"],
    ]);
    expect(obs.log()).toEqual([]);
    expect(packets()).toEqual([]);
  });

  it("never reports the password", async () => {
    keys.setProfiles([{ ...obsProfile(obs.port), password: "example-secret" }]);

    expect(await press(outro)).toEqual(["alert"]);
    expect(failures.map(({ error }) => error.kind)).toEqual(["wrong-password"]);
    expect(JSON.stringify(failures)).not.toContain("example-secret");
  });
});
