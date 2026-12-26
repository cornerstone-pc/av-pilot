import assert from "node:assert/strict";
import { openTcpClient } from "../../test/fakes/clients";
import type { CameraFake } from "../device-fakes";
import { loopbackHost } from "../device-host";
import type { Panel } from "../panel";
import type { Journey, Stage } from "../stage";
import type { StreamDeckHost } from "../stream-deck-host";
import { waitUntil } from "../wait";
import { countSince } from "./volunteer";

const cameraName = "Camera 1";
const preset = 5;
const holdLimitMs = 1000;
const recallPacket = "8101043f0205ff";
const savePacket = "8101043f0105ff";
const movePacket = "8101060218140f06070000050100ff";
const presetError = "Type a whole number from 0 to 89 for the preset.";

async function addCamera(panel: Panel, port: number): Promise<string> {
  await panel.fillDevice({
    type: "PTZOptics camera",
    name: cameraName,
    host: loopbackHost,
    port,
  });
  await panel.save();
  await waitUntil("the Device dropdown offers the camera", async () =>
    (await panel.deviceOptions()).includes(cameraName),
  );
  return `the Device dropdown offers ${cameraName}`;
}

async function pickPreset(deck: StreamDeckHost, panel: Panel): Promise<string> {
  await panel.pick("Device", cameraName);
  const mark = deck.mark();
  await panel.typePreset(String(preset));
  await waitUntil("the host gets setSettings", () => countSince(deck, mark, "setSettings") > 0);
  const [message] = deck.receivedSince(mark).filter(({ event }) => event === "setSettings");
  assert.deepEqual(message, { event: "setSettings", payload: { device: cameraName, preset } });
  assert.equal(await panel.presetError(), "", "The panel shows an error");
  await panel.screenshot("key-settings");
  return `the host got setSettings with ${cameraName} and preset ${preset}`;
}

async function setUpKey(
  { deck, step, startCamera, openPanel }: Stage,
  showsHoldLine: boolean,
): Promise<CameraFake> {
  const camera = await startCamera();
  const panel = await openPanel();
  await step("Read the panel", async () => {
    assert.equal(await panel.showsHoldLine(), showsHoldLine, "The hold line is wrong");
    return `the panel ${showsHoldLine ? "shows" : "does not show"} the hold line`;
  });
  await step("Add the camera in the Devices part", () => addCamera(panel, camera.port));
  await step(`Pick the camera and preset ${preset}`, () => pickPreset(deck, panel));
  return camera;
}

async function waitForMark(
  deck: StreamDeckHost,
  mark: number,
  event: "showOk" | "showAlert",
): Promise<void> {
  await waitUntil(`the host gets ${event}`, () => countSince(deck, mark, event) > 0);
  const other = event === "showOk" ? "showAlert" : "showOk";
  assert.equal(countSince(deck, mark, other), 0, `The host got ${other}`);
}

async function pressToPreset(deck: StreamDeckHost, camera: CameraFake): Promise<string> {
  const mark = deck.mark();
  deck.pressKey();
  await waitForMark(deck, mark, "showOk");
  assert.deepEqual(camera.packets(), [recallPacket], "The packets at the camera differ");
  assert.equal(camera.state().lastPreset, preset, "The camera is at another preset");
  return `packet ${recallPacket}, the camera is at preset ${preset}, showOk`;
}

export const cameraPresetJourneys: Journey[] = [
  {
    id: "recall",
    action: "recall-preset",
    async run(stage) {
      const { deck, step } = stage;
      const camera = await setUpKey(stage, false);
      await step("Press the key", () => pressToPreset(deck, camera));
    },
  },
  {
    id: "recall-stopped-camera",
    action: "recall-preset",
    async run(stage) {
      const { deck, step } = stage;
      const camera = await setUpKey(stage, false);
      await step("Stop the camera and press the key", async () => {
        await camera.stop();
        const mark = deck.mark();
        deck.pressKey();
        await waitForMark(deck, mark, "showAlert");
        assert.deepEqual(camera.packets(), [], "The camera got a packet");
        return "showAlert, and no showOk";
      });
    },
  },
  {
    id: "save",
    action: "save-preset",
    async run(stage) {
      const { deck, step } = stage;
      const camera = await setUpKey(stage, true);
      await step("Move the camera with its remote control", async () => {
        const remote = await openTcpClient(camera.port);
        remote.send(Buffer.from(movePacket, "hex"));
        await remote.receive(6);
        await remote.close();
        return `the camera is at ${JSON.stringify(camera.state().position)}`;
      });
      const { position } = camera.state();
      await step("Hold the key for one second", async () => {
        const mark = deck.mark();
        const heldAtMs = performance.now();
        deck.holdKey();
        await waitForMark(deck, mark, "showOk");
        const heldMs = Math.round(performance.now() - heldAtMs);
        assert.ok(heldMs >= holdLimitMs, `The key saved after ${heldMs} ms`);
        assert.deepEqual(camera.packets(), [movePacket, savePacket], "The packets differ");
        assert.deepEqual(camera.state().presets, new Map([[preset, position]]));
        return `packet ${savePacket} and showOk after ${heldMs} ms with the key down, preset ${preset} holds the position`;
      });
      await step("Release the key, then press it for a short time", async () => {
        const mark = deck.mark();
        deck.releaseKey();
        deck.pressKey();
        await waitForMark(deck, mark, "showAlert");
        assert.equal(countSince(deck, mark, "showAlert"), 1, "The release shows an alert");
        assert.deepEqual(camera.packets(), [movePacket, savePacket], "The camera got a packet");
        return "the long hold saved one time, and the short press gave the one showAlert";
      });
    },
  },
  {
    id: "save-short-press",
    action: "save-preset",
    async run(stage) {
      const { deck, step } = stage;
      const camera = await setUpKey(stage, true);
      await step("Press the key for a short time", async () => {
        const mark = deck.mark();
        deck.pressKey();
        await waitForMark(deck, mark, "showAlert");
        assert.deepEqual(camera.packets(), [], "The camera got a packet");
        assert.equal(camera.state().presets.size, 0, "The camera saved a preset");
        return "showAlert, no packet, and no saved preset";
      });
    },
  },
  {
    id: "invalid-preset",
    action: "recall-preset",
    async run(stage) {
      const { deck, step, openPanel } = stage;
      await setUpKey(stage, false);
      const panel = await openPanel();
      await waitUntil("the panel offers the camera", async () =>
        (await panel.deviceOptions()).includes(cameraName),
      );
      for (const text of ["90", "5.5"]) {
        await step(`Type the preset ${text}`, async () => {
          const mark = deck.mark();
          await panel.typePreset(text);
          await waitUntil(
            "the panel shows the error",
            async () => (await panel.presetError()) === presetError,
          );
          assert.equal(countSince(deck, mark, "setSettings"), 0, "The panel saved the preset");
          await panel.screenshot(`preset-${text}`);
          return `the panel shows "${presetError}", and the host got no setSettings`;
        });
      }
      await step("Close the panel and open it again", async () => {
        const reopened = await openPanel();
        await waitUntil("the panel offers the camera", async () =>
          (await reopened.deviceOptions()).includes(cameraName),
        );
        const shown = [await reopened.selected("Device"), await reopened.preset()];
        assert.deepEqual(shown, [cameraName, String(preset)], "The key lost its settings");
        return `the panel shows ${shown.join(", ")}`;
      });
    },
  },
  {
    id: "recall-multi-action",
    action: "recall-preset",
    isInMultiAction: true,
    async run(stage) {
      const { deck, step } = stage;
      const camera = await setUpKey(stage, false);
      await step("Press the Multi Action", () => pressToPreset(deck, camera));
    },
  },
];
