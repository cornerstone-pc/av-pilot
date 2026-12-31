import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { openUdpClient } from "../../test/fakes/clients";
import type { X32Fake } from "../device-fakes";
import type { Panel } from "../panel";
import type { Journey, Stage } from "../stage";
import type { StreamDeckHost } from "../stream-deck-host";
import { waitUntil } from "../wait";
import {
  addX32,
  changeAtConsole,
  configureKey,
  countSince,
  lastImage,
  pressToAlert,
  restartToState,
  stateImage,
  waitForImage,
  x32Name,
} from "./volunteer";

type Mode = "Record" | "Stop" | "Toggle";
type SetUp = { x32: X32Fake; panel: Panel };

const stopped = 0;
const playback = 2;
const recording = 4;
const settleMs = 300;

function tapePacket(state: number): string {
  return Buffer.concat([
    Buffer.from("/-stat/tape/state\0\0\0,i\0\0"),
    Buffer.from([0, 0, 0, state]),
  ]).toString("hex");
}

function elapsedPacket(seconds: number): Buffer {
  return Buffer.concat([
    Buffer.from("/-stat/tape/etime\0\0\0,i\0\0"),
    Buffer.from([0, 0, 0, seconds]),
  ]);
}

function titlesSince(deck: StreamDeckHost, mark: number): (string | undefined)[] {
  return deck
    .receivedSince(mark)
    .flatMap((message) => (message.event === "setTitle" ? [message.payload.title] : []));
}

async function setUpKey(stage: Stage, mode: Mode): Promise<SetUp> {
  const x32 = await stage.startX32();
  const panel = await stage.openPanel();
  await stage.step("Add the X32 in the Devices part", () => addX32(panel, x32Name, x32.port));
  await stage.step(`Pick the device and ${mode}`, () =>
    configureKey(stage, panel, { device: x32Name, mode }),
  );
  return { x32, panel };
}

async function changeRecorder(
  stage: Stage,
  x32: X32Fake,
  [action, state]: [action: string, state: number],
): Promise<void> {
  await stage.step(action, () =>
    changeAtConsole(stage, x32, {
      packet: tapePacket(state),
      state: state === recording ? 1 : 0,
    }),
  );
}

async function pressToTapeState(
  { deck }: Stage,
  x32: X32Fake,
  state: typeof stopped | typeof recording,
): Promise<string> {
  const image = stateImage(deck, state === recording ? 1 : 0);
  const mark = deck.mark();
  const firstPacket = x32.packetCount();
  deck.pressKey();
  await waitForImage(deck, mark, image);
  assert.deepEqual(x32.writesSince(firstPacket), [tapePacket(state)], "The packets differ");
  assert.equal(x32.tapeState(), state, "The state of the recorder differs");
  assert.equal(countSince(deck, mark, "showAlert"), 0, "The key shows an alert");
  return `packet ${tapePacket(state)}, the recorder is in state ${state}, setImage ${image}`;
}

async function pressToNoWrite({ deck }: Stage, x32: X32Fake): Promise<string> {
  const state = x32.tapeState();
  const image = stateImage(deck, state === recording ? 1 : 0);
  const mark = deck.mark();
  const firstPacket = x32.packetCount();
  deck.pressKey();
  await waitForImage(deck, mark, image);
  await delay(settleMs);
  assert.deepEqual(x32.writesSince(firstPacket), [], "The X32 got a write");
  assert.equal(x32.tapeState(), state, "The state of the recorder differs");
  assert.equal(countSince(deck, mark, "showAlert"), 0, "The key shows an alert");
  return `no write, the recorder stays in state ${state}, setImage ${image}, and no alert`;
}

async function pressToReason(
  { deck, readPluginLog }: Stage,
  x32: X32Fake,
  { reason, writes }: { reason: string; writes: string[] },
): Promise<string> {
  const mark = deck.mark();
  const firstPacket = x32.packetCount();
  deck.pressKey();
  await waitUntil("the host gets showAlert", () => countSince(deck, mark, "showAlert") > 0);
  assert.deepEqual(x32.writesSince(firstPacket), writes, "The packets at the X32 differ");
  assert.equal(x32.tapeState(), stopped, "The recorder is not in state 0");
  assert.equal(lastImage(deck, mark), stateImage(deck, 0), "The key shows a recording");
  const findLine = async (): Promise<string | undefined> =>
    (await readPluginLog())
      .split("\n")
      .find((line) => line.includes("Recorder failed") && line.includes(reason));
  await waitUntil(`the log shows ${reason}`, async () => (await findLine()) !== undefined);
  return `showAlert, ${writes.length} writes, and the log shows ${(await findLine())?.trim()}`;
}

export const recorderJourneys: Journey[] = [
  {
    id: "record",
    action: "recorder",
    async run(stage) {
      const { x32 } = await setUpKey(stage, "Record");
      await stage.step("Press the key", () => pressToTapeState(stage, x32, recording));
      await stage.step("Press the key again", () => pressToNoWrite(stage, x32));
    },
  },
  {
    id: "stop",
    action: "recorder",
    async run(stage) {
      const { x32 } = await setUpKey(stage, "Stop");
      await changeRecorder(stage, x32, ["Start a recording at the console", recording]);
      await stage.step("Press the key", () => pressToTapeState(stage, x32, stopped));
      await stage.step("Press the key again", () => pressToNoWrite(stage, x32));
    },
  },
  {
    id: "stop-playback",
    action: "recorder",
    async run(stage) {
      const { x32 } = await setUpKey(stage, "Stop");
      await changeRecorder(stage, x32, ["Play a file at the console", playback]);
      await stage.step("Press the key", () => pressToNoWrite(stage, x32));
    },
  },
  {
    id: "toggle",
    action: "recorder",
    async run(stage) {
      const { x32 } = await setUpKey(stage, "Toggle");
      await stage.step("Press the key", () => pressToTapeState(stage, x32, recording));
      await stage.step("Press the key again", () => pressToTapeState(stage, x32, stopped));
    },
  },
  {
    id: "no-usb-stick",
    action: "recorder",
    async run(stage) {
      const { x32 } = await setUpKey(stage, "Record");
      x32.setRecorderConditions({ isUsbMounted: false });
      await stage.step("Press the key with no USB stick in the console", () =>
        pressToReason(stage, x32, { reason: "no-usb-stick", writes: [] }),
      );
    },
  },
  {
    id: "not-recording",
    action: "recorder",
    async run(stage) {
      const { x32 } = await setUpKey(stage, "Record");
      x32.setRecorderConditions({ isRecorderStuck: true });
      await stage.step("Press the key while the recorder stays in state 0", () =>
        pressToReason(stage, x32, { reason: "not-recording", writes: [tapePacket(recording)] }),
      );
    },
  },
  {
    id: "console-change",
    action: "recorder",
    async run(stage) {
      const { x32 } = await setUpKey(stage, "Record");
      await changeRecorder(stage, x32, ["Start a recording at the console", recording]);
      await changeRecorder(stage, x32, ["Stop the recording at the console", stopped]);
    },
  },
  {
    id: "elapsed-time",
    action: "recorder",
    async run(stage) {
      const { deck, step } = stage;
      const { x32 } = await setUpKey(stage, "Record");
      await changeRecorder(stage, x32, ["Start a recording at the console", recording]);
      await step("Record for 75 seconds", async () => {
        const mark = deck.mark();
        const console = await openUdpClient(x32.port);
        console.send(elapsedPacket(75));
        await waitUntil("the host gets the title 1:15", () =>
          titlesSince(deck, mark).includes("1:15"),
        );
        await console.close();
        return "the host got setTitle 1:15";
      });
      const mark = deck.mark();
      await changeRecorder(stage, x32, ["Stop the recording at the console", stopped]);
      await step("Look at the title", async () => {
        await waitUntil("the host gets setTitle with no title", () => {
          const titles = titlesSince(deck, mark);
          return titles.length > 0 && titles.at(-1) === undefined;
        });
        return "the host got setTitle with no title";
      });
    },
  },
  {
    id: "restart",
    action: "recorder",
    async run(stage) {
      const { x32 } = await setUpKey(stage, "Record");
      await changeRecorder(stage, x32, ["Start a recording at the console", recording]);
      await stage.step("Start the plugin again", () => restartToState(stage, 1));
    },
  },
  {
    id: "panel-reopen",
    action: "recorder",
    async run(stage) {
      await setUpKey(stage, "Toggle");
      await stage.step("Close the panel and open it again", async () => {
        const panel = await stage.openPanel();
        await waitUntil(`the panel shows ${x32Name}`, async () =>
          (await panel.deviceOptions()).includes(x32Name),
        );
        const shown = [await panel.selected("Device"), await panel.selected("Mode")];
        assert.deepEqual(shown, [x32Name, "Toggle"], "The panel lost a choice");
        return `the panel shows ${shown.join(", ")}`;
      });
    },
  },
  {
    id: "no-device",
    action: "recorder",
    async run(stage) {
      const x32 = await stage.startX32();
      await stage.step("Press a key that has no device", async () => {
        const proof = await pressToAlert(stage.deck);
        assert.equal(x32.packetCount(), 0, "The X32 got a packet");
        return `${proof}, and no packet at the X32`;
      });
    },
  },
  {
    id: "silent-console",
    action: "recorder",
    async run(stage) {
      const silent = await stage.startSilentConsole();
      const panel = await stage.openPanel();
      await stage.step("Add a console that does not answer", () =>
        addX32(panel, x32Name, silent.port),
      );
      await stage.step("Pick the device and Record", () =>
        configureKey(stage, panel, { device: x32Name, mode: "Record" }, "showAlert"),
      );
      await stage.step("Press the key", () => pressToAlert(stage.deck));
    },
  },
  {
    id: "multi-action",
    action: "recorder",
    isInMultiAction: true,
    async run(stage) {
      const { x32, panel } = await setUpKey(stage, "Record");
      await stage.step("Press the Multi Action", () => pressToTapeState(stage, x32, recording));
      await stage.step("Pick Stop", () =>
        configureKey(stage, panel, { device: x32Name, mode: "Stop" }),
      );
      await stage.step("Press the Multi Action again", () => pressToTapeState(stage, x32, stopped));
    },
  },
];
