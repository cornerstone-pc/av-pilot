import assert from "node:assert/strict";
import type { X32Fake } from "../device-fakes";
import type { Journey, Stage } from "../stage";
import { waitUntil } from "../wait";
import {
  addX32,
  changeAtConsole,
  configureKey,
  pressToAlert,
  pressToMuteState,
  restartToState,
  x32Name,
} from "./volunteer";

const strip = "Aux In 5";
const onAddress = "/auxin/05/mix/on";

function stripPacket(state: 0 | 1): string {
  return Buffer.from(`${onAddress}\0\0\0\0,i\0\0\0\0\0${state === 1 ? "\0" : "\x01"}`).toString(
    "hex",
  );
}

async function pressStrip({ deck }: Stage, x32: X32Fake, state: 0 | 1): Promise<string> {
  return await pressToMuteState(
    { deck, x32, state },
    { name: strip, packet: stripPacket(state), isMuted: () => x32.isMuted(onAddress) },
  );
}

async function setUpKey(stage: Stage, mode: "Mute" | "Unmute" | "Toggle"): Promise<X32Fake> {
  const x32 = await stage.startX32();
  const panel = await stage.openPanel();
  await stage.step("Add the X32 in the Devices part", () => addX32(panel, x32Name, x32.port));
  await stage.step(`Pick the device, ${strip}, and ${mode}`, () =>
    configureKey(stage, panel, { device: x32Name, strip, mode }),
  );
  return x32;
}

export const muteChannelJourneys: Journey[] = [
  {
    id: "mute",
    action: "mute-channel",
    async run(stage) {
      const { step } = stage;
      const x32 = await setUpKey(stage, "Mute");
      await step("Press the key", () => pressStrip(stage, x32, 1));
      await step("Press the key again", () => pressStrip(stage, x32, 1));
    },
  },
  {
    id: "unmute",
    action: "mute-channel",
    async run(stage) {
      const { step } = stage;
      const x32 = await setUpKey(stage, "Unmute");
      await step("Mute the strip at the console", () =>
        changeAtConsole(stage, x32, { packet: stripPacket(1), state: 1 }),
      );
      await step("Press the key", () => pressStrip(stage, x32, 0));
    },
  },
  {
    id: "toggle",
    action: "mute-channel",
    async run(stage) {
      const { step } = stage;
      const x32 = await setUpKey(stage, "Toggle");
      await step("Press the key", () => pressStrip(stage, x32, 1));
      await step("Press the key again", () => pressStrip(stage, x32, 0));
    },
  },
  {
    id: "console-change",
    action: "mute-channel",
    async run(stage) {
      const x32 = await setUpKey(stage, "Mute");
      await stage.step("Mute the strip at the console", () =>
        changeAtConsole(stage, x32, { packet: stripPacket(1), state: 1 }),
      );
      await stage.step("Unmute the strip at the console", () =>
        changeAtConsole(stage, x32, { packet: stripPacket(0), state: 0 }),
      );
    },
  },
  {
    id: "restart",
    action: "mute-channel",
    async run(stage) {
      const x32 = await setUpKey(stage, "Mute");
      await stage.step("Mute the strip at the console", () =>
        changeAtConsole(stage, x32, { packet: stripPacket(1), state: 1 }),
      );
      await stage.step("Start the plugin again", () => restartToState(stage, 1));
    },
  },
  {
    id: "panel-reopen",
    action: "mute-channel",
    async run(stage) {
      await setUpKey(stage, "Toggle");
      await stage.step("Close the panel and open it again", async () => {
        const panel = await stage.openPanel();
        await waitUntil(`the panel shows ${x32Name}`, async () =>
          (await panel.deviceOptions()).includes(x32Name),
        );
        const shown = [
          await panel.selected("Device"),
          await panel.selected("Strip"),
          await panel.selected("Mode"),
        ];
        assert.deepEqual(shown, [x32Name, strip, "Toggle"], "The panel lost a choice");
        return `the panel shows ${shown.join(", ")}`;
      });
    },
  },
  {
    id: "no-device",
    action: "mute-channel",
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
    action: "mute-channel",
    async run(stage) {
      const silent = await stage.startSilentConsole();
      const panel = await stage.openPanel();
      await stage.step("Add a console that does not answer", () =>
        addX32(panel, x32Name, silent.port),
      );
      await stage.step(`Pick the device, ${strip}, and Mute`, () =>
        configureKey(stage, panel, { device: x32Name, strip, mode: "Mute" }, "showAlert"),
      );
      await stage.step("Press the key", () => pressToAlert(stage.deck));
    },
  },
  {
    id: "multi-action",
    action: "mute-channel",
    isInMultiAction: true,
    async run(stage) {
      const { step } = stage;
      const x32 = await setUpKey(stage, "Unmute");
      await step("Mute the strip at the console", () =>
        changeAtConsole(stage, x32, { packet: stripPacket(1), state: 1 }),
      );
      await step("Press the Multi Action", () => pressStrip(stage, x32, 0));
    },
  },
];
