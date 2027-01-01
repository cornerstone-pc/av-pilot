import assert from "node:assert/strict";
import { openUdpClient } from "../../test/fakes/clients";
import type { X32Fake } from "../device-fakes";
import type { Panel } from "../panel";
import type { Journey, Stage } from "../stage";
import type { StreamDeckHost } from "../stream-deck-host";
import { waitUntil } from "../wait";
import {
  addX32,
  configureKey,
  countSince,
  lastImage,
  muteGroupPacket,
  pressToAlert,
  restartToState,
  stateImage,
  waitForImage,
  x32Name,
} from "./volunteer";

type GroupChoice = "No change" | "Mute" | "Unmute";

const groupNumbers = [1, 2, 3, 4, 5, 6];
const oneMicChoices: GroupChoice[] = ["Unmute", "Mute", "Mute", "Mute", "No change", "No change"];
const muteChoices = groupNumbers.map((): GroupChoice => "Mute");
const presiderChoices: GroupChoice[] = [
  "No change",
  "Unmute",
  "Mute",
  "No change",
  "No change",
  "No change",
];
const preacherChoices: GroupChoice[] = [
  "No change",
  "Mute",
  "Unmute",
  "No change",
  "No change",
  "No change",
];
const silentChoices: GroupChoice[] = [
  "No change",
  "Mute",
  "Mute",
  "No change",
  "No change",
  "No change",
];
const firstSpeakerChoices: GroupChoice[] = [
  "Unmute",
  "Mute",
  "Mute",
  "No change",
  "No change",
  "No change",
];
const thirdSpeakerChoices: GroupChoice[] = [
  "Mute",
  "Mute",
  "Unmute",
  "No change",
  "No change",
  "No change",
];
const keepChoices = groupNumbers.map((): GroupChoice => "No change");

async function pickGroups(
  { deck, step }: Stage,
  panel: Panel,
  choices: GroupChoice[],
): Promise<void> {
  await step(`Pick the device, and ${choices.join(", ")}`, async () => {
    const mark = deck.mark();
    await panel.pick("Device", x32Name);
    for (const [index, choice] of choices.entries()) {
      await panel.pick(`Group ${index + 1}`, choice);
    }
    await waitUntil(
      "the host gets setSettings for each pick",
      () => countSince(deck, mark, "setSettings") === choices.length + 1,
    );
    await panel.screenshot("key-settings");
    return "the host got setSettings for each pick";
  });
}

async function configureGroups(
  stage: Stage,
  port: number,
  { panel, choices }: { panel: Panel; choices: GroupChoice[] },
): Promise<void> {
  await stage.step("Add the X32 in the Devices part", () => addX32(panel, x32Name, port));
  await pickGroups(stage, panel, choices);
}

async function setUpKey(stage: Stage, choices: GroupChoice[]): Promise<X32Fake> {
  const x32 = await stage.startX32();
  await configureGroups(stage, x32.port, { panel: await stage.openPanel(), choices });
  return x32;
}

async function muteGroup1AtConsole(x32: X32Fake): Promise<string> {
  const console = await openUdpClient(x32.port);
  console.send(Buffer.from(muteGroupPacket(1, 1), "hex"));
  await waitUntil("group 1 is muted", () => x32.isMuteGroupActive(1));
  await console.close();
  assert.ok(!x32.isMuteGroupActive(2), "Group 2 is muted");
  return "group 1 is muted, and group 2 is live";
}

function activeGroups(x32: X32Fake): number[] {
  return groupNumbers.filter((group) => x32.isMuteGroupActive(group));
}

async function pressToGroups(
  deck: StreamDeckHost,
  x32: X32Fake,
  { packets, active }: { packets: string[]; active: number[] },
): Promise<string> {
  const mark = deck.mark();
  const firstPacket = x32.packetCount();
  deck.pressKey();
  await waitUntil("the host gets showOk", () => countSince(deck, mark, "showOk") > 0);
  assert.equal(countSince(deck, mark, "showAlert"), 0, "The key shows an alert");
  assert.deepEqual(x32.writesSince(firstPacket), packets, "The packets at the X32 differ");
  assert.deepEqual(activeGroups(x32), active, "The muted groups at the X32 differ");
  return `showOk, packets [${packets.join(", ")}], muted groups [${active.join(", ")}]`;
}

async function pressToOneMic(deck: StreamDeckHost, x32: X32Fake): Promise<string> {
  const firstPacket = x32.packetCount();
  const proof = await pressToGroups(deck, x32, {
    packets: [
      muteGroupPacket(2, 1),
      muteGroupPacket(3, 1),
      muteGroupPacket(4, 1),
      muteGroupPacket(1, 0),
    ],
    active: [2, 3, 4],
  });
  const untouched = x32
    .packetLog()
    .slice(firstPacket)
    .filter(
      ({ decoded }) =>
        decoded.kind === "message" &&
        ["/config/mute/5", "/config/mute/6"].includes(decoded.address),
    );
  assert.deepEqual(untouched, [], "The X32 got a packet for group 5 or 6");
  return `${proof}, no packet for groups 5 and 6`;
}

async function pressSwitch(deck: StreamDeckHost, x32: X32Fake, state: 0 | 1): Promise<string> {
  const image = stateImage(deck, state);
  const mark = deck.mark();
  const firstPacket = x32.packetCount();
  deck.pressKey();
  await waitForImage(deck, mark, image);
  assert.equal(countSince(deck, mark, "showAlert"), 0, "The key shows an alert");
  assert.deepEqual(x32.writesSince(firstPacket), [], "The X32 got a write");
  return `setImage ${image}, and no write at the X32`;
}

async function turnOnOneSpeaker(stage: Stage, choices: GroupChoice[]): Promise<X32Fake> {
  const { deck, step } = stage;
  const x32 = await setUpKey(stage, choices);
  deck.addKey("one-speaker");
  const panel = await stage.openPanel();
  await step("Add a One Speaker key and pick the device", async () => {
    await waitUntil(`the panel shows ${x32Name}`, async () =>
      (await panel.deviceOptions()).includes(x32Name),
    );
    const mark = deck.mark();
    await panel.pick("Device", x32Name);
    await waitForImage(deck, mark, stateImage(deck, 0));
    const shown = [await panel.selected("Group not in use"), await panel.selected("Group in use")];
    assert.deepEqual(shown, ["2", "3"], "The groups of the panel differ");
    await panel.screenshot("one-speaker-settings");
    return `the panel shows group 2 not in use and group 3 in use, and setImage ${stateImage(deck, 0)}`;
  });
  await step("Press the One Speaker key", () => pressSwitch(deck, x32, 1));
  return x32;
}

async function pressMicState(
  { deck, step }: Stage,
  x32: X32Fake,
  proof: { packets: string[]; active: number[] },
): Promise<void> {
  deck.chooseKey("mic-state");
  deck.placeKey();
  await step("Press the Mic State key", () => pressToGroups(deck, x32, proof));
}

async function pressBothKeys(deck: StreamDeckHost, x32: X32Fake): Promise<string> {
  const mark = deck.mark();
  const firstPacket = x32.packetCount();
  deck.pressKey();
  deck.chooseKey("mic-state");
  deck.pressKey();
  await waitUntil("each key gets a mark", () => {
    const marks = countSince(deck, mark, "showOk") + countSince(deck, mark, "showAlert");
    return marks === 2;
  });
  assert.deepEqual(activeGroups(x32), [1, 2], "The state of the second key did not win");
  assert.equal(countSince(deck, mark, "showAlert"), 0, "A key shows an alert");
  const packets = [
    muteGroupPacket(2, 1),
    muteGroupPacket(3, 1),
    muteGroupPacket(1, 0),
    muteGroupPacket(1, 1),
    muteGroupPacket(2, 1),
    muteGroupPacket(3, 0),
  ];
  assert.deepEqual(x32.writesSince(firstPacket), packets, "The packets of the presses mixed");
  return `two showOk, packets [${packets.join(", ")}], muted groups [1, 2]`;
}

const preacherLive = { packets: [muteGroupPacket(2, 1), muteGroupPacket(3, 0)], active: [2] };

export const micStateJourneys: Journey[] = [
  {
    id: "set",
    action: "mic-state",
    async run(stage) {
      const x32 = await setUpKey(stage, oneMicChoices);
      await stage.step("Mute group 1 at the console", () => muteGroup1AtConsole(x32));
      await stage.step("Press the key", () => pressToOneMic(stage.deck, x32));
    },
  },
  {
    id: "mute-all",
    action: "mic-state",
    async run(stage) {
      const x32 = await setUpKey(stage, muteChoices);
      await stage.step("Press the key", () =>
        pressToGroups(stage.deck, x32, {
          packets: groupNumbers.map((group) => muteGroupPacket(group, 1)),
          active: groupNumbers,
        }),
      );
    },
  },
  {
    id: "no-change",
    action: "mic-state",
    async run(stage) {
      const x32 = await setUpKey(stage, keepChoices);
      await stage.step("Press the key", () =>
        pressToGroups(stage.deck, x32, { packets: [], active: [] }),
      );
    },
  },
  {
    id: "panel-reopen",
    action: "mic-state",
    async run(stage) {
      await setUpKey(stage, oneMicChoices);
      await stage.step("Close the panel and open it again", async () => {
        const panel = await stage.openPanel();
        await waitUntil(`the panel shows ${x32Name}`, async () =>
          (await panel.deviceOptions()).includes(x32Name),
        );
        const shown = await Promise.all([
          panel.selected("Device"),
          ...groupNumbers.map((group) => panel.selected(`Group ${group}`)),
        ]);
        assert.deepEqual(shown, [x32Name, ...oneMicChoices], "The panel lost a choice");
        return `the panel shows ${shown.join(", ")}`;
      });
    },
  },
  {
    id: "no-device",
    action: "mic-state",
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
    action: "mic-state",
    async run(stage) {
      const silent = await stage.startSilentConsole();
      const panel = await stage.openPanel();
      await configureGroups(stage, silent.port, { panel, choices: oneMicChoices });
      await stage.step("Press the key", async () => {
        const proof = await pressToAlert(stage.deck);
        assert.equal(countSince(stage.deck, 0, "showOk"), 0, "The key shows the OK mark");
        await waitUntil("the log shows the timeout", async () =>
          (await stage.readPluginLog())
            .split("\n")
            .some((line) => line.includes("Mic state failed") && line.includes("timeout")),
        );
        return `${proof}, no showOk, and the log shows the timeout`;
      });
    },
  },
  {
    id: "multi-action",
    action: "mic-state",
    isInMultiAction: true,
    async run(stage) {
      const x32 = await setUpKey(stage, oneMicChoices);
      await stage.step("Mute group 1 at the console", () => muteGroup1AtConsole(x32));
      await stage.step("Press the Multi Action", () => pressToOneMic(stage.deck, x32));
    },
  },
  {
    id: "fast-presses",
    action: "mic-state",
    async run(stage) {
      const { deck, step } = stage;
      const x32 = await setUpKey(stage, thirdSpeakerChoices);
      deck.addKey("mic-state");
      const panel = await stage.openPanel();
      await waitUntil(`the panel shows ${x32Name}`, async () =>
        (await panel.deviceOptions()).includes(x32Name),
      );
      await pickGroups(stage, panel, firstSpeakerChoices);
      await step("Press the added key, then the first key, with no wait", () =>
        pressBothKeys(deck, x32),
      );
    },
  },
  {
    id: "group-mute-follows",
    action: "mic-state",
    async run(stage) {
      const { deck, step } = stage;
      const x32 = await setUpKey(stage, oneMicChoices);
      deck.addKey("mute-group");
      const panel = await stage.openPanel();
      await step("Add a Group Mute key for group 2", () =>
        configureKey(stage, panel, { device: x32Name, group: 2, mode: "Toggle" }),
      );
      await step("Press the Mic State key", async () => {
        const mutedImage = stateImage(deck, 1);
        assert.equal(
          lastImage(deck, 0),
          stateImage(deck, 0),
          "The Group Mute key does not show live",
        );
        const mark = deck.mark();
        deck.chooseKey("mic-state");
        deck.pressKey();
        await waitForImage(deck, mark, mutedImage);
        assert.ok(x32.isMuteGroupActive(2), "Group 2 is live");
        return `group 2 is muted, and the Group Mute key got setImage ${mutedImage}`;
      });
    },
  },
  {
    id: "one-speaker-on",
    action: "mic-state",
    async run(stage) {
      const x32 = await turnOnOneSpeaker(stage, presiderChoices);
      await pressMicState(stage, x32, preacherLive);
    },
  },
  {
    id: "one-speaker-off",
    action: "mic-state",
    async run(stage) {
      const x32 = await turnOnOneSpeaker(stage, presiderChoices);
      await stage.step("Press the One Speaker key again", () => pressSwitch(stage.deck, x32, 0));
      await pressMicState(stage, x32, {
        packets: [muteGroupPacket(3, 1), muteGroupPacket(2, 0)],
        active: [3],
      });
    },
  },
  {
    id: "one-speaker-preach",
    action: "mic-state",
    async run(stage) {
      const x32 = await turnOnOneSpeaker(stage, preacherChoices);
      await pressMicState(stage, x32, preacherLive);
    },
  },
  {
    id: "one-speaker-silent",
    action: "mic-state",
    async run(stage) {
      const x32 = await turnOnOneSpeaker(stage, silentChoices);
      await pressMicState(stage, x32, {
        packets: [muteGroupPacket(2, 1), muteGroupPacket(3, 1)],
        active: [2, 3],
      });
    },
  },
  {
    id: "one-speaker-restart",
    action: "mic-state",
    async run(stage) {
      const x32 = await turnOnOneSpeaker(stage, presiderChoices);
      await stage.step("Start the plugin again", () => restartToState(stage, 1));
      await pressMicState(stage, x32, preacherLive);
    },
  },
];
