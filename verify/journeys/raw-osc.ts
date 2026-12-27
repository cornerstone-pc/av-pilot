import assert from "node:assert/strict";
import type { X32Fake } from "../device-fakes";
import type { Panel } from "../panel";
import type { Journey, Stage } from "../stage";
import type { StreamDeckHost } from "../stream-deck-host";
import { waitUntil } from "../wait";
import { addX32, countSince, muteGroupPacket, pressToAlert, x32Name } from "./volunteer";

type RawMessage = {
  address: string;
  argument: { label: "Int" | "Float"; type: "i" | "f"; value: number };
};

const faderAddress = "/ch/01/mix/fader";
const nearestStepToHalf = Math.fround(512 / 1023);
const faderHalfPacket = Buffer.from(`${faderAddress}\0\0\0\0,f\0\0\x3f\0\0\0`).toString("hex");
const faderHalf: RawMessage = {
  address: faderAddress,
  argument: { label: "Float", type: "f", value: 0.5 },
};
const muteGroup3: RawMessage = {
  address: "/config/mute/3",
  argument: { label: "Int", type: "i", value: 1 },
};
const addressError = "Type an address that starts with / and has no space.";
const intError = "Type a whole number from -2147483648 to 2147483647.";

function lastSavedSettings(deck: StreamDeckHost, mark: number): string | undefined {
  const saved = deck.receivedSince(mark).findLast(({ event }) => event === "setSettings");
  return saved?.event === "setSettings" ? JSON.stringify(saved.payload) : undefined;
}

async function openPanelWithDevice(stage: Stage, port: number): Promise<Panel> {
  const panel = await stage.openPanel();
  await stage.step("Add the X32 in the Devices part", () => addX32(panel, x32Name, port));
  await stage.step("Pick the device", async () => {
    await panel.pick("Device", x32Name);
    return `the panel shows ${await panel.selected("Device")}`;
  });
  return panel;
}

async function configureMessage(
  stage: Stage,
  port: number,
  { address, argument: { label, type, value } }: RawMessage,
): Promise<Panel> {
  const { deck, step } = stage;
  const panel = await openPanelWithDevice(stage, port);
  await step(`Type ${address} and the ${label} ${value}`, async () => {
    const mark = deck.mark();
    const settings = JSON.stringify({ device: x32Name, address, args: [{ type, value }] });
    await panel.typeAddress(address);
    await panel.pickArgumentType(1, label);
    await panel.typeArgument(1, String(value));
    await waitUntil(
      "the host gets setSettings with the message",
      () => lastSavedSettings(deck, mark) === settings,
    );
    const errors = [await panel.addressError(), await panel.argumentError(1)];
    assert.deepEqual(errors, ["", ""], "The panel shows an error");
    await panel.screenshot("key-settings");
    return `the host got setSettings ${settings}`;
  });
  return panel;
}

async function pressToOk(deck: StreamDeckHost): Promise<void> {
  const mark = deck.mark();
  deck.pressKey();
  await waitUntil("the host gets showOk", () => countSince(deck, mark, "showOk") > 0);
  assert.equal(countSince(deck, mark, "showAlert"), 0, "The key shows an alert");
}

async function pressToFaderHalf(deck: StreamDeckHost, x32: X32Fake): Promise<string> {
  await pressToOk(deck);
  await waitUntil("the X32 gets the packet", () => x32.writesSince(0).length > 0);
  assert.deepEqual(x32.writesSince(0), [faderHalfPacket], "The packets at the X32 differ");
  assert.equal(x32.faderLevel(faderAddress), nearestStepToHalf, "The level differs");
  return `showOk, packet ${faderHalfPacket}, the fader is at ${nearestStepToHalf}`;
}

export const rawOscJourneys: Journey[] = [
  {
    id: "float",
    action: "raw-osc",
    async run(stage) {
      const x32 = await stage.startX32();
      await configureMessage(stage, x32.port, faderHalf);
      await stage.step("Press the key", () => pressToFaderHalf(stage.deck, x32));
    },
  },
  {
    id: "int",
    action: "raw-osc",
    async run(stage) {
      const x32 = await stage.startX32();
      await configureMessage(stage, x32.port, muteGroup3);
      await stage.step("Press the key", async () => {
        const packet = muteGroupPacket(3, 1);
        await pressToOk(stage.deck);
        await waitUntil("the X32 gets the packet", () => x32.writesSince(0).length > 0);
        assert.deepEqual(x32.writesSince(0), [packet], "The packets at the X32 differ");
        assert.ok(x32.isMuteGroupActive(3), "Group 3 is live");
        return `showOk, packet ${packet}, group 3 is muted`;
      });
    },
  },
  {
    id: "bad-address",
    action: "raw-osc",
    async run(stage) {
      const { deck, step } = stage;
      const x32 = await stage.startX32();
      const panel = await openPanelWithDevice(stage, x32.port);
      await step("Type an address with no leading slash and the Float 0.5", async () => {
        await panel.typeAddress("ch/01/mix/fader");
        await panel.pickArgumentType(1, "Float");
        await panel.typeArgument(1, "0.5");
        await waitUntil(
          "the panel shows the error",
          async () => (await panel.addressError()) === addressError,
        );
        assert.equal(await panel.argumentError(1), "", "The argument shows an error");
        assert.equal(countSince(deck, 0, "setSettings"), 0, "The panel saved the address");
        await panel.screenshot("bad-address");
        return `the panel shows "${addressError}", and the host got no setSettings`;
      });
      await step("Press the key", async () => {
        const proof = await pressToAlert(deck);
        assert.equal(countSince(deck, 0, "showOk"), 0, "The key shows the OK mark");
        assert.deepEqual(x32.writesSince(0), [], "The X32 got a write");
        return `${proof}, no showOk, and no write at the X32`;
      });
    },
  },
  {
    id: "bad-value",
    action: "raw-osc",
    async run(stage) {
      const { deck, step } = stage;
      const x32 = await stage.startX32();
      const panel = await configureMessage(stage, x32.port, muteGroup3);
      await step('Type "abc" in the Int field', async () => {
        const mark = deck.mark();
        await panel.typeArgument(1, "abc");
        await waitUntil(
          "the panel shows the error",
          async () => (await panel.argumentError(1)) === intError,
        );
        assert.equal(countSince(deck, mark, "setSettings"), 0, "The panel saved the value");
        await panel.screenshot("int-abc");
        return `the panel shows "${intError}", and the host got no setSettings`;
      });
    },
  },
  {
    id: "panel-reopen",
    action: "raw-osc",
    async run(stage) {
      const x32 = await stage.startX32();
      await configureMessage(stage, x32.port, faderHalf);
      await stage.step("Close the panel and open it again", async () => {
        const panel = await stage.openPanel();
        await waitUntil(`the panel shows ${x32Name}`, async () =>
          (await panel.deviceOptions()).includes(x32Name),
        );
        const shown = [
          await panel.selected("Device"),
          await panel.address(),
          await panel.selectedArgumentType(1),
          await panel.argumentText(1),
          await panel.selectedArgumentType(2),
        ];
        assert.deepEqual(
          shown,
          [x32Name, faderAddress, "Float", "0.5", "None"],
          "The panel lost a choice",
        );
        return `the panel shows ${shown.join(", ")}`;
      });
    },
  },
  {
    id: "no-device",
    action: "raw-osc",
    async run(stage) {
      const x32 = await stage.startX32();
      await stage.step("Press a key that has no device", async () => {
        const proof = await pressToAlert(stage.deck);
        assert.equal(countSince(stage.deck, 0, "showOk"), 0, "The key shows the OK mark");
        assert.equal(x32.packetCount(), 0, "The X32 got a packet");
        return `${proof}, no showOk, and no packet at the X32`;
      });
    },
  },
  {
    id: "silent-console",
    action: "raw-osc",
    async run(stage) {
      const silent = await stage.startSilentConsole();
      await configureMessage(stage, silent.port, faderHalf);
      await stage.step("Press the key", async () => {
        await pressToOk(stage.deck);
        return "showOk, and no showAlert";
      });
    },
  },
  {
    id: "multi-action",
    action: "raw-osc",
    isInMultiAction: true,
    async run(stage) {
      const x32 = await stage.startX32();
      await configureMessage(stage, x32.port, faderHalf);
      await stage.step("Press the Multi Action", () => pressToFaderHalf(stage.deck, x32));
    },
  },
];
