import assert from "node:assert/strict";
import type { CameraFake, ObsFake } from "../device-fakes";
import { loopbackHost } from "../device-host";
import type { Panel } from "../panel";
import type { Journey, Stage } from "../stage";
import type { StreamDeckHost } from "../stream-deck-host";
import { waitUntil } from "../wait";
import { countSince } from "./volunteer";

const obsName = "Booth OBS";
const obsPassword = "booth-password";
const cameraName = "Camera 1";
const coverMs = 1000;
const replacedCoverMs = 3000;
const timerSlackMs = 20;
const coverLimitMs = coverMs + 500;

type Shot = { camera?: string; preset?: string; coverScene?: string; coverTime?: string };
type Fakes = { obs: ObsFake; camera: CameraFake };

const longCoverMs = 3000;
const replacedMoveMs = 2500;
const moveShot: Shot = { camera: cameraName, preset: "3", coverScene: "black", coverTime: "1" };
const longCoverShot: Shot = { ...moveShot, coverTime: String(longCoverMs / 1000) };

function recallPacket(preset: number): string {
  return Buffer.from([0x81, 0x01, 0x04, 0x3f, 0x02, preset, 0xff]).toString("hex");
}

async function addDevice(
  panel: Panel,
  fields: Parameters<Panel["fillDevice"]>[0] & { name: string },
): Promise<void> {
  await panel.fillDevice({ host: loopbackHost, ...fields });
  await panel.save();
  await waitUntil(`the list shows ${fields.name}`, async () =>
    (await panel.listedDevices()).some((line) => line.startsWith(fields.name)),
  );
  await waitUntil("the form is empty again", async () => (await panel.formName()) === "");
}

async function openPanelWithDevices(
  stage: Stage,
  ...cameraOptions: Parameters<Stage["startCamera"]>
): Promise<Fakes & { panel: Panel }> {
  const obs = await stage.startObs(obsPassword);
  const camera = await stage.startCamera(...cameraOptions);
  const panel = await stage.openPanel();
  await stage.step("Add OBS and the camera in the Devices part", async () => {
    await addDevice(panel, {
      type: "OBS",
      name: obsName,
      port: obs.port,
      password: obsPassword,
    });
    await addDevice(panel, { type: "PTZOptics camera", name: cameraName, port: camera.port });
    return `the list shows ${obsName} and ${cameraName}`;
  });
  return { obs, camera, panel };
}

async function pickObs(panel: Panel): Promise<void> {
  await panel.pick("OBS", obsName);
  await waitUntil("the panel lists the scenes of OBS", async () =>
    (await panel.choices("Scene")).includes("preach"),
  );
}

async function setShot(
  { deck, step }: Stage,
  panel: Panel,
  scene: string,
  { camera, preset, coverScene, coverTime = "2" }: Shot = {},
): Promise<void> {
  await step(
    `Set the scene ${scene}${preset === undefined ? "" : ` and preset ${preset}`}`,
    async () => {
      const mark = deck.mark();
      if ((await panel.selected("OBS")) !== obsName) {
        await pickObs(panel);
      }
      await panel.pick("Scene", scene);
      if (camera !== undefined) {
        await panel.pick("Camera", camera);
      }
      if (preset !== undefined) {
        await panel.typePreset(preset);
      }
      if (coverScene !== undefined) {
        await panel.pick("Cover scene", coverScene);
      }
      await panel.typeCoverTime(coverTime);
      const settings = {
        device: obsName,
        scene,
        ...(camera === undefined ? {} : { camera }),
        ...(preset === undefined ? {} : { preset: Number(preset) }),
        ...(coverScene === undefined ? {} : { coverScene }),
        coverSeconds: Number(coverTime),
      };
      await waitUntil("the host gets the settings of the key", () =>
        deck
          .receivedSince(mark)
          .some(
            (message) =>
              message.event === "setSettings" && Bun.deepEquals(message.payload, settings, true),
          ),
      );
      await panel.screenshot(`key-${scene}`);
      return `the host got setSettings ${JSON.stringify(settings)}`;
    },
  );
}

async function waitForMark(
  deck: StreamDeckHost,
  mark: number,
  event: "showOk" | "showAlert",
): Promise<void> {
  await waitUntil(`the host gets ${event}`, () => countSince(deck, mark, event) > 0);
  const other = event === "showOk" ? "showAlert" : "showOk";
  assert.equal(countSince(deck, mark, event), 1, `The host got ${event} more than one time`);
  assert.equal(countSince(deck, mark, other), 0, `The host got ${other}`);
}

function shownScenes(obs: ObsFake, first = 0): string[] {
  return obs
    .sceneChanges()
    .slice(first)
    .map(({ sceneName }) => sceneName);
}

async function pressToMove(
  deck: StreamDeckHost,
  { obs, camera }: Fakes,
  { fromMs, toMs } = { fromMs: coverMs - timerSlackMs, toMs: coverLimitMs },
): Promise<string> {
  const mark = deck.mark();
  deck.pressKey();
  await waitForMark(deck, mark, "showOk");
  assert.deepEqual(shownScenes(obs), ["black", "preach"], "The scene changes differ");
  assert.deepEqual(camera.commands(), [recallPacket(3)], "The packets at the camera differ");
  const [black, preach] = obs.sceneChanges();
  const [recall] = camera.packetLog();
  const okAtMs = deck.atMsSince(mark, "showOk");
  assert.ok(black && preach && recall && okAtMs !== undefined, "A step has no time");
  assert.ok(black.changedAtMs < recall.receivedAtMs, "The camera moved before the cover scene");
  const waitedMs = Math.round(preach.changedAtMs - recall.receivedAtMs);
  assert.ok(
    waitedMs >= fromMs && waitedMs <= toMs,
    `The scene came ${waitedMs} ms after the packet`,
  );
  assert.ok(okAtMs > preach.changedAtMs, "The host got showOk before the last scene");
  return `OBS shows "black", then the camera gets ${recallPacket(3)}, then OBS shows "preach" after ${waitedMs} ms, then showOk`;
}

async function pressToSceneOnly(
  deck: StreamDeckHost,
  { obs, camera }: Fakes,
  scene: string,
): Promise<string> {
  const firstChange = obs.sceneChanges().length;
  const firstPacket = camera.packets().length;
  const mark = deck.mark();
  deck.pressKey();
  await waitForMark(deck, mark, "showOk");
  assert.deepEqual(shownScenes(obs, firstChange), [scene], "The scene changes differ");
  assert.deepEqual(camera.packets().slice(firstPacket), [], "The camera got a packet");
  return `OBS shows only "${scene}", the camera gets no packet, showOk`;
}

async function waitForMoveLine(stage: Stage, end: string): Promise<string> {
  const start = `Stream View: Camera move ended {"camera":"${cameraName}","preset":3,`;
  let moveLines: string[] = [];
  await waitUntil("the log shows the end of the move", async () => {
    const pluginLog = await stage.readPluginLog();
    moveLines = pluginLog.split("\n").filter((line) => line.includes("Camera move ended"));
    return moveLines.length > 0;
  });
  const [line = ""] = moveLines;
  assert.equal(moveLines.length, 1, "The log shows more than one line for the move");
  assert.ok(line.includes(start), `The line of the move differs: ${line}`);
  assert.match(line.slice(line.indexOf(start) + start.length), new RegExp(`^${end}}$`));
  return line.slice(line.indexOf("Camera move ended"));
}

async function waitForLog(stage: Stage, parts: string[]): Promise<void> {
  await waitUntil(`the log shows ${parts.join(" and ")}`, async () => {
    const pluginLog = await stage.readPluginLog();
    return parts.every((part) => pluginLog.includes(part));
  });
  assert.ok(!(await stage.readPluginLog()).includes(obsPassword), "The log holds the password");
}

export const streamViewJourneys: Journey[] = [
  {
    id: "move",
    action: "stream-view",
    async run(stage) {
      const { panel, ...fakes } = await openPanelWithDevices(stage);
      await setShot(stage, panel, "preach", moveShot);
      await stage.step("Press the key", () => pressToMove(stage.deck, fakes));
    },
  },
  {
    id: "short-move",
    action: "stream-view",
    async run(stage) {
      const { panel, ...fakes } = await openPanelWithDevices(stage, { moveMs: 500 });
      await setShot(stage, panel, "preach", longCoverShot);
      await stage.step("Press the key with a move of 500 ms", () =>
        pressToMove(stage.deck, fakes, { fromMs: 500 - timerSlackMs, toMs: 1500 }),
      );
    },
  },
  {
    id: "long-move",
    action: "stream-view",
    async run(stage) {
      const { panel, ...fakes } = await openPanelWithDevices(stage, { moveMs: 2000 });
      await setShot(stage, panel, "preach", longCoverShot);
      await stage.step("Press the key with a move of 2 s", () =>
        pressToMove(stage.deck, fakes, {
          fromMs: 2000 - timerSlackMs,
          toMs: longCoverMs - timerSlackMs,
        }),
      );
    },
  },
  {
    id: "upper-limit",
    action: "stream-view",
    async run(stage) {
      const { panel, ...fakes } = await openPanelWithDevices(stage, {
        moveMs: 800,
        completion: "never",
        answersPosition: false,
      });
      await setShot(stage, panel, "preach", moveShot);
      await stage.step("Press the key with a camera that gives no signal", () =>
        pressToMove(stage.deck, fakes),
      );
      await stage.step("Read the plugin log", () =>
        waitForMoveLine(
          stage,
          '"cause":"limit","ackMs":\\d+,"completionMs":null,"firstPositionChangeMs":null,"endMs":\\d+',
        ),
      );
    },
  },
  {
    id: "early-completion",
    action: "stream-view",
    async run(stage) {
      const { panel, ...fakes } = await openPanelWithDevices(stage, {
        moveMs: 800,
        completion: "at-once",
        answersPosition: false,
      });
      await setShot(stage, panel, "preach", moveShot);
      await stage.step("Press the key with a camera that sends Completion at once", () =>
        pressToMove(stage.deck, fakes),
      );
      await stage.step("Read the plugin log", () =>
        waitForMoveLine(
          stage,
          '"cause":"limit","ackMs":\\d+,"completionMs":\\d+,"firstPositionChangeMs":null,"endMs":\\d+',
        ),
      );
    },
  },
  {
    id: "log-line",
    action: "stream-view",
    async run(stage) {
      const { panel, ...fakes } = await openPanelWithDevices(stage, { moveMs: 800 });
      await setShot(stage, panel, "preach", longCoverShot);
      await stage.step("Press the key with a move of 800 ms", () =>
        pressToMove(stage.deck, fakes, { fromMs: 800 - timerSlackMs, toMs: 1800 }),
      );
      await stage.step("Read the plugin log", () =>
        waitForMoveLine(
          stage,
          '"cause":"completion","ackMs":\\d+,"completionMs":\\d+,"firstPositionChangeMs":\\d+,"endMs":\\d+',
        ),
      );
    },
  },
  {
    id: "same-preset",
    action: "stream-view",
    async run(stage) {
      const { panel, ...fakes } = await openPanelWithDevices(stage);
      await setShot(stage, panel, "preach", moveShot);
      await stage.step("Press the key", () => pressToMove(stage.deck, fakes));
      await stage.step("Press the key again", () => pressToSceneOnly(stage.deck, fakes, "preach"));
    },
  },
  {
    id: "no-preset",
    action: "stream-view",
    async run(stage) {
      const { panel, ...fakes } = await openPanelWithDevices(stage);
      await setShot(stage, panel, "outro");
      await stage.step("Press the key", () => pressToSceneOnly(stage.deck, fakes, "outro"));
    },
  },
  {
    id: "after-recall-preset",
    action: "recall-preset",
    async run(stage) {
      const { deck, step } = stage;
      const { panel: recallPanel, ...fakes } = await openPanelWithDevices(stage);
      const { obs, camera } = fakes;
      await step("Press a Camera: Go to Preset key with preset 3", async () => {
        await recallPanel.pick("Device", cameraName);
        const settingsMark = deck.mark();
        await recallPanel.typePreset("3");
        await waitUntil(
          "the host gets setSettings",
          () => countSince(deck, settingsMark, "setSettings") > 0,
        );
        const mark = deck.mark();
        deck.pressKey();
        await waitForMark(deck, mark, "showOk");
        assert.deepEqual(camera.packets(), [recallPacket(3)], "The packets differ");
        assert.deepEqual(shownScenes(obs), [], "Camera: Go to Preset changed the scene");
        return `packet ${recallPacket(3)}, showOk`;
      });
      await recallPanel.close();
      await step("Replace the key with a Stream View key", async () => {
        await waitUntil("the panel closes", () => !deck.isConnected("panel"));
        deck.replaceKey("stream-view");
        return "the same plugin process gets willDisappear, then willAppear of stream-view";
      });
      const panel = await stage.openPanel();
      await waitUntil("the panel offers OBS", async () =>
        (await panel.choices("OBS")).includes(obsName),
      );
      await setShot(stage, panel, "preach", moveShot);
      await step("Press the Stream View key", () => pressToSceneOnly(deck, fakes, "preach"));
    },
  },
  {
    id: "latest-press-wins",
    action: "stream-view",
    async run(stage) {
      const { deck, step } = stage;
      const { panel, obs, camera } = await openPanelWithDevices(stage, { moveMs: replacedMoveMs });
      await setShot(stage, panel, "praise", {
        ...moveShot,
        preset: "1",
        coverTime: String(replacedCoverMs / 1000),
      });
      const mark = deck.mark();
      await step("Press the key with preset 1", async () => {
        deck.pressKey();
        await waitUntil("the camera gets the packet", () => camera.commands().length === 1);
        assert.deepEqual(shownScenes(obs), ["black"], "The scene changes differ");
        return `OBS shows "black", the camera gets ${recallPacket(1)}`;
      });
      await setShot(stage, panel, "preach", moveShot);
      await step("Press the key with preset 3 inside the first move", async () => {
        const movedMs = performance.now() - (camera.packetLog()[0]?.receivedAtMs ?? 0);
        assert.ok(movedMs < replacedMoveMs, `The first move is over after ${movedMs} ms`);
        assert.deepEqual(shownScenes(obs), ["black"], "The first cover time is over");
        deck.pressKey();
        await waitForMark(deck, mark, "showOk");
        assert.deepEqual(camera.commands(), [recallPacket(1), recallPacket(3)]);
        assert.deepEqual(shownScenes(obs), ["black", "black", "preach"]);
        return `the camera gets ${recallPacket(3)}, OBS shows "preach", showOk`;
      });
      await step("Wait for the end of the first cover time", async () => {
        const recalledAtMs = camera.packetLog()[0]?.receivedAtMs ?? Infinity;
        const endsAtMs = recalledAtMs + replacedCoverMs + 500;
        assert.ok(
          (obs.sceneChanges().at(-1)?.changedAtMs ?? Infinity) < recalledAtMs + replacedCoverMs,
          "The second press ended after the first cover time",
        );
        await waitUntil("the first cover time is over", () => performance.now() > endsAtMs);
        assert.deepEqual(shownScenes(obs), ["black", "black", "preach"]);
        await waitForMark(deck, mark, "showOk");
        return 'OBS still shows "preach", never "praise", and the first press gave no mark';
      });
    },
  },
  {
    id: "double-press",
    action: "stream-view",
    async run(stage) {
      const { deck, step } = stage;
      const { panel, obs, camera } = await openPanelWithDevices(stage);
      await setShot(stage, panel, "preach", moveShot);
      await step("Press the key two times inside the cover time", async () => {
        const mark = deck.mark();
        const firstPressAtMs = performance.now();
        deck.pressKey();
        await waitUntil(
          "300 ms pass after the first press",
          () => performance.now() >= firstPressAtMs + 300,
        );
        assert.deepEqual(shownScenes(obs), ["black"], "The scene changes differ");
        const secondPressMs = Math.round(performance.now() - firstPressAtMs);
        deck.pressKey();
        await waitForMark(deck, mark, "showOk");
        assert.deepEqual(shownScenes(obs), ["black", "preach"], "The scene changes differ");
        assert.deepEqual(camera.commands(), [recallPacket(3)], "The packets at the camera differ");
        const shownAtMs = obs.sceneChanges().at(-1)?.changedAtMs ?? Number.NaN;
        const recalledAtMs = camera.packetLog()[0]?.receivedAtMs ?? Number.NaN;
        const shownMs = Math.round(shownAtMs - firstPressAtMs);
        assert.ok(
          shownAtMs - recalledAtMs >= coverMs - timerSlackMs && shownMs < coverMs + 250,
          `The scene came ${shownMs} ms after the first press`,
        );
        return `the second press comes after ${secondPressMs} ms, the camera gets only ${recallPacket(3)}, OBS shows "black", then "preach" ${shownMs} ms after the first press, one showOk`;
      });
    },
  },
  {
    id: "second-press",
    action: "stream-view",
    async run(stage) {
      const { deck, step } = stage;
      const { panel, ...fakes } = await openPanelWithDevices(stage, { moveMs: 2000 });
      await setShot(stage, panel, "preach", longCoverShot);
      await step("Press the key two times inside a move of 2 s", async () => {
        const secondPress = setTimeout(() => deck.pressKey(), 1000);
        const proof = await pressToMove(deck, fakes, {
          fromMs: 2000 - timerSlackMs,
          toMs: longCoverMs - timerSlackMs,
        }).finally(() => clearTimeout(secondPress));
        return `the second press comes after 1000 ms, ${proof}`;
      });
    },
  },
  {
    id: "obs-stopped",
    action: "stream-view",
    async run(stage) {
      const { deck, step } = stage;
      const { panel, obs, camera } = await openPanelWithDevices(stage);
      await setShot(stage, panel, "preach", moveShot);
      await step("Stop OBS and press the key", async () => {
        await obs.stop();
        const mark = deck.mark();
        const pressedAtMs = performance.now();
        deck.pressKey();
        await waitForMark(deck, mark, "showAlert");
        assert.deepEqual(camera.commands(), [recallPacket(3)], "The packets differ");
        assert.deepEqual(shownScenes(obs), [], "OBS changed the scene");
        const recalledAtMs = camera.packetLog()[0]?.receivedAtMs ?? Infinity;
        const delayMs = Math.round(recalledAtMs - pressedAtMs);
        assert.ok(delayMs < 1000, `The camera got the packet after ${delayMs} ms`);
        await waitForLog(stage, ["cover-scene", "connection-failed"]);
        return `the camera gets ${recallPacket(3)} ${delayMs} ms after the press, showAlert, and the log shows connection-failed`;
      });
    },
  },
  {
    id: "camera-stopped",
    action: "stream-view",
    async run(stage) {
      const { deck, step } = stage;
      const { panel, obs, camera } = await openPanelWithDevices(stage);
      await setShot(stage, panel, "preach", moveShot);
      await step("Stop the camera and press the key", async () => {
        await camera.stop();
        const mark = deck.mark();
        deck.pressKey();
        await waitForMark(deck, mark, "showAlert");
        assert.deepEqual(shownScenes(obs), ["black", "preach"], "The scene changes differ");
        const [black, preach] = obs.sceneChanges();
        assert.ok(black && preach, "A scene change has no time");
        const waitedMs = Math.round(preach.changedAtMs - black.changedAtMs);
        assert.ok(waitedMs < 500, `The scene came ${waitedMs} ms after the cover scene`);
        await waitForLog(stage, ["preset", "ECONNREFUSED"]);
        return `OBS shows "black", then "preach" ${waitedMs} ms later, showAlert, and the log shows ECONNREFUSED`;
      });
    },
  },
  {
    id: "scene-list",
    action: "stream-view",
    async run(stage) {
      const { deck, step } = stage;
      const { panel, obs } = await openPanelWithDevices(stage);
      const sceneNames = [
        "intro",
        "preside",
        "silent prayer",
        "camera only",
        "praise",
        "preach",
        "PowerPoint only",
        "outro",
        "black",
      ];
      await step("Pick OBS", async () => {
        await pickObs(panel);
        assert.deepEqual(await panel.choices("Scene"), ["Select a scene", ...sceneNames]);
        assert.deepEqual(await panel.choices("Cover scene"), ["No cover scene", ...sceneNames]);
        assert.deepEqual(await panel.choices("Camera"), ["No camera", cameraName]);
        assert.ok(await panel.showsCoverTimeLine(), "The panel does not show the cover time line");
        return `Scene and Cover scene list the ${sceneNames.length} scenes of OBS, and the line under Max cover time shows`;
      });
      await step("Save a wrong password, then the correct one", async () => {
        await panel.edit(obsName);
        await panel.fillDevice({ password: "wrong-password" });
        await panel.save();
        await waitUntil("the panel shows the refusal", async () =>
          (await panel.obsError()).startsWith("OBS refused the password."),
        );
        await panel.edit(obsName);
        await panel.fillDevice({ password: obsPassword });
        await panel.save();
        await waitUntil("the panel lists the scenes again", async () =>
          (await panel.choices("Scene")).includes("preach"),
        );
        assert.equal(await panel.obsError(), "", "The panel still shows the refusal");
        return "the panel shows the refusal, then lists the scenes with no new pick of OBS";
      });
      await setShot(stage, panel, "preach", moveShot);
      await step("Type a bad preset and a bad max cover time", async () => {
        const mark = deck.mark();
        await panel.typePreset("90");
        assert.equal(await panel.presetError(), "Type a whole number from 0 to 89 for the preset.");
        await panel.typeCoverTime("11");
        assert.equal(await panel.coverTimeError(), "Type a max cover time from 0 to 10 seconds.");
        await panel.screenshot("bad-fields");
        assert.equal(countSince(deck, mark, "setSettings"), 0, "The panel saved a bad value");
        return "the panel shows the two error lines, and the host got no setSettings";
      });
      await step("Rename preach in OBS and open the panel again", async () => {
        const renamed = sceneNames.map((name) => (name === "preach" ? "sermon" : name));
        obs.setScenes(renamed);
        const reopened = await stage.openPanel();
        await waitUntil(
          "the panel marks the missing scene",
          async () => (await reopened.selected("Scene")) === "preach (not in OBS)",
        );
        assert.deepEqual(await reopened.choices("Scene"), ["preach (not in OBS)", ...renamed]);
        const shown = [
          await reopened.selected("OBS"),
          await reopened.selected("Camera"),
          await reopened.preset(),
          await reopened.selected("Cover scene"),
          await reopened.coverTime(),
        ];
        assert.deepEqual(shown, [obsName, cameraName, "3", "black", "1"]);
        await reopened.screenshot("missing-scene");
        return 'Scene shows "preach (not in OBS)", and each other field keeps its saved value';
      });
      await step("Stop OBS and open the panel again", async () => {
        await obs.stop();
        const reopened = await stage.openPanel();
        await waitUntil("the panel shows the cause", async () =>
          (await reopened.obsError()).startsWith("No OBS WebSocket server at "),
        );
        assert.equal(await reopened.selected("Scene"), "preach");
        assert.equal(await reopened.selected("Cover scene"), "black");
        await reopened.screenshot("obs-stopped");
        return `the panel shows "${await reopened.obsError()}" and keeps preach and black`;
      });
    },
  },
  {
    id: "stale-names",
    action: "stream-view",
    async run(stage) {
      const { deck, step } = stage;
      const { panel, ...fakes } = await openPanelWithDevices(stage);
      const renamedObs = "Main OBS";
      const renamedCamera = "Main camera";
      await setShot(stage, panel, "preach", moveShot);
      await step("Change the names of OBS and the camera", async () => {
        await panel.edit(obsName);
        await addDevice(panel, { name: renamedObs });
        await panel.edit(cameraName);
        await addDevice(panel, { name: renamedCamera });
        return `the list shows ${renamedObs} and ${renamedCamera}`;
      });
      const reopened = await stage.openPanel();
      await step("Open the panel again", async () => {
        await waitUntil("the panel lists the scenes of OBS", async () =>
          (await reopened.choices("Scene")).includes("outro"),
        );
        assert.deepEqual(await reopened.choices("OBS"), [renamedObs]);
        assert.deepEqual(await reopened.choices("Camera"), ["No camera", renamedCamera]);
        assert.equal(await reopened.selected("Camera"), renamedCamera);
        assert.equal(await reopened.obsError(), "", "The panel shows an error");
        await reopened.screenshot("stale-names");
        return `the panel shows ${renamedObs} and ${renamedCamera}, and lists the scenes`;
      });
      await step("Press the key that has the old names", () => pressToMove(deck, fakes));
      await step("Change the max cover time", async () => {
        const mark = deck.mark();
        await reopened.typeCoverTime("2");
        await waitUntil(
          "the host gets setSettings",
          () => countSince(deck, mark, "setSettings") > 0,
        );
        const [message] = deck.receivedSince(mark).filter(({ event }) => event === "setSettings");
        assert.partialDeepStrictEqual(message, {
          payload: { device: renamedObs, camera: renamedCamera },
        });
        return `the key holds the names ${renamedObs} and ${renamedCamera}`;
      });
    },
  },
  {
    id: "multi-action",
    action: "stream-view",
    isInMultiAction: true,
    async run(stage) {
      const { panel, ...fakes } = await openPanelWithDevices(stage);
      await setShot(stage, panel, "preach", moveShot);
      await stage.step("Press the Multi Action", () => pressToMove(stage.deck, fakes));
    },
  },
];
