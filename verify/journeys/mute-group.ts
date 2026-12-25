import assert from "node:assert/strict";
import { openUdpClient } from "../../test/fakes/clients";
import type { X32Fake } from "../device-fakes";
import type { Journey, Stage } from "../stage";
import { waitUntil } from "../wait";
import {
  addX32,
  configureKey,
  lastState,
  muteGroupPacket,
  pressToAlert,
  pressToState,
  x32Name,
} from "./volunteer";

const group = 4;

async function setUpKey(stage: Stage, mode: "Mute" | "Unmute" | "Toggle"): Promise<X32Fake> {
  const x32 = await stage.startX32();
  const panel = await stage.openPanel();
  await stage.step("Add the X32 in the Devices part", () => addX32(panel, x32Name, x32.port));
  await stage.step(`Pick the device, group ${group}, and ${mode}`, () =>
    configureKey(stage, panel, { device: x32Name, group, mode }),
  );
  return x32;
}

async function changeAtConsole({ deck }: Stage, x32: X32Fake, state: 0 | 1): Promise<string> {
  await waitUntil("the plugin subscribes to the X32", x32.hasSubscriber);
  const mark = deck.mark();
  const console = await openUdpClient(x32.port);
  console.send(Buffer.from(muteGroupPacket(group, state), "hex"));
  await waitUntil(`the host gets setState ${state}`, () => lastState(deck, mark) === state);
  await console.close();
  return `the host got setState ${state} with no key press`;
}

export const muteGroupJourneys: Journey[] = [
  {
    id: "mute",
    action: "mute-group",
    async run(stage) {
      const { deck, step } = stage;
      const x32 = await setUpKey(stage, "Mute");
      await step("Press the key", () => pressToState({ deck, x32, group, state: 1 }));
      await step("Press the key again", () => pressToState({ deck, x32, group, state: 1 }));
    },
  },
  {
    id: "unmute",
    action: "mute-group",
    async run(stage) {
      const { deck, step } = stage;
      const x32 = await setUpKey(stage, "Unmute");
      await step("Mute the group at the console", () => changeAtConsole(stage, x32, 1));
      await step("Press the key", () => pressToState({ deck, x32, group, state: 0 }));
    },
  },
  {
    id: "toggle",
    action: "mute-group",
    async run(stage) {
      const { deck, step } = stage;
      const x32 = await setUpKey(stage, "Toggle");
      await step("Press the key", () => pressToState({ deck, x32, group, state: 1 }));
      await step("Press the key again", () => pressToState({ deck, x32, group, state: 0 }));
    },
  },
  {
    id: "console-change",
    action: "mute-group",
    async run(stage) {
      const x32 = await setUpKey(stage, "Mute");
      await stage.step("Mute the group at the console", () => changeAtConsole(stage, x32, 1));
      await stage.step("Unmute the group at the console", () => changeAtConsole(stage, x32, 0));
    },
  },
  {
    id: "panel-reopen",
    action: "mute-group",
    async run(stage) {
      await setUpKey(stage, "Toggle");
      await stage.step("Close the panel and open it again", async () => {
        const panel = await stage.openPanel();
        await waitUntil(`the panel shows ${x32Name}`, async () =>
          (await panel.deviceOptions()).includes(x32Name),
        );
        const shown = [
          await panel.selected("Device"),
          await panel.selected("Group"),
          await panel.selected("Mode"),
        ];
        assert.deepEqual(shown, [x32Name, String(group), "Toggle"], "The panel lost a choice");
        return `the panel shows ${shown.join(", ")}`;
      });
    },
  },
  {
    id: "no-device",
    action: "mute-group",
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
    action: "mute-group",
    async run(stage) {
      const silent = await stage.startSilentConsole();
      const panel = await stage.openPanel();
      await stage.step("Add a console that does not answer", () =>
        addX32(panel, x32Name, silent.port),
      );
      await stage.step("Pick the device, group 1, and Mute", () =>
        configureKey(stage, panel, { device: x32Name, group: 1, mode: "Mute" }, "showAlert"),
      );
      await stage.step("Press the key", () => pressToAlert(stage.deck));
    },
  },
];
