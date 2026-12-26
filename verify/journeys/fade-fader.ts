import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import type { X32Fake } from "../device-fakes";
import type { Panel } from "../panel";
import type { Journey, Stage } from "../stage";
import { waitUntil } from "../wait";
import { addX32, countSince, pressToAlert, x32Name } from "./volunteer";

type Fade = { levelDb: number; durationSeconds: number };

const strip = "Aux In 5";
const stripAddress = "/auxin/05";
const faderAddress = `${stripAddress}/mix/fader`;
const zeroDbLevel = Math.fround(767 / 1023);
const musicUp: Fade = { levelDb: 0, durationSeconds: 3 };
const musicDown: Fade = { levelDb: -90, durationSeconds: 0.5 };
const levelError = "Type a level from -90 to 10 dB.";
const durationError = "Type a duration from 0 to 60 seconds.";

async function typeFade(
  { deck }: Stage,
  panel: Panel,
  { levelDb, durationSeconds }: Fade,
): Promise<string> {
  const mark = deck.mark();
  const settings = { device: x32Name, strip: stripAddress, levelDb, durationSeconds };
  await panel.typeFadeValue("Level (dB)", String(levelDb));
  await panel.typeFadeValue("Duration (s)", String(durationSeconds));
  await waitUntil("the host gets setSettings with the fade", () => {
    const saved = deck.receivedSince(mark).findLast(({ event }) => event === "setSettings");
    return (
      saved?.event === "setSettings" && JSON.stringify(saved.payload) === JSON.stringify(settings)
    );
  });
  const errors = [await panel.levelError(), await panel.durationError()];
  assert.deepEqual(errors, ["", ""], "The panel shows an error");
  await panel.screenshot("key-settings");
  return `the host got setSettings ${JSON.stringify(settings)}`;
}

async function configureFade(
  stage: Stage,
  { port, fade }: { port: number; fade: Fade },
): Promise<Panel> {
  const panel = await stage.openPanel();
  await stage.step("Add the X32 in the Devices part", () => addX32(panel, x32Name, port));
  await stage.step(
    `Pick the device and ${strip}, type ${fade.levelDb} dB and ${fade.durationSeconds} s`,
    async () => {
      await panel.pick("Device", x32Name);
      await panel.pick("Strip", strip);
      return await typeFade(stage, panel, fade);
    },
  );
  return panel;
}

async function pressToOk({ deck }: Stage): Promise<number> {
  const mark = deck.mark();
  const pressedAtMs = performance.now();
  deck.pressKey();
  await waitUntil("the host gets showOk", () => countSince(deck, mark, "showOk") > 0);
  return pressedAtMs;
}

async function waitForLevel(x32: X32Fake, level: number): Promise<void> {
  await waitUntil(`the fader is at ${level}`, () => x32.faderLevel(faderAddress) === level);
}

export const fadeFaderJourneys: Journey[] = [
  {
    id: "fade",
    action: "fade-fader",
    async run(stage) {
      const { deck, step } = stage;
      const x32 = await stage.startX32();
      await configureFade(stage, { port: x32.port, fade: musicUp });
      const mark = deck.mark();
      let pressedAtMs = 0;
      await step("Press the key", async () => {
        pressedAtMs = await pressToOk(stage);
        const level = x32.faderLevel(faderAddress);
        assert.ok(level < zeroDbLevel / 2, `The fader is at ${level} at the OK mark`);
        return `showOk after ${Math.round(performance.now() - pressedAtMs)} ms, the fader is at ${level}`;
      });
      await step("Wait for the end of the fade", async () => {
        await waitForLevel(x32, zeroDbLevel);
        const writes = x32.faderWrites();
        const levels = writes.map(({ level }) => level);
        const fadeMs = Math.round((writes.at(-1)?.receivedAtMs ?? 0) - pressedAtMs);
        assert.ok(Math.abs(fadeMs - 3000) <= 250, `The fade ends after ${fadeMs} ms`);
        assert.ok(writes.length >= 45, `The fade has ${writes.length} writes`);
        assert.deepEqual(
          levels,
          levels.toSorted((left, right) => left - right),
          "The fader goes down",
        );
        assert.equal(countSince(deck, mark, "showOk"), 1, "The key shows more than one OK mark");
        assert.equal(countSince(deck, mark, "showAlert"), 0, "The key shows an alert");
        return `${writes.length} writes in ${fadeMs} ms, the fader is at ${zeroDbLevel}`;
      });
    },
  },
  {
    id: "instant",
    action: "fade-fader",
    async run(stage) {
      const x32 = await stage.startX32();
      await configureFade(stage, { port: x32.port, fade: { ...musicUp, durationSeconds: 0 } });
      await stage.step("Press the key", async () => {
        await pressToOk(stage);
        await waitForLevel(x32, zeroDbLevel);
        await delay(200);
        const writes = x32.faderWrites();
        assert.equal(writes.length, 1, "The X32 got more than one write");
        return `showOk, one write, the fader is at ${zeroDbLevel}`;
      });
    },
  },
  {
    id: "second-fade",
    action: "fade-fader",
    async run(stage) {
      const { deck, step } = stage;
      const x32 = await stage.startX32();
      const panel = await configureFade(stage, { port: x32.port, fade: musicUp });
      const mark = deck.mark();
      await step("Press the key", async () => {
        await pressToOk(stage);
        await waitUntil("the fader goes up", () => x32.faderWrites().length >= 5);
        return `showOk, the fader is at ${x32.faderLevel(faderAddress)}`;
      });
      await step(`Type ${musicDown.levelDb} dB and ${musicDown.durationSeconds} s`, () =>
        typeFade(stage, panel, musicDown),
      );
      await step("Press the key during the fade", async () => {
        const level = x32.faderLevel(faderAddress);
        assert.ok(level > 0 && level < zeroDbLevel, `The first fade is at ${level}`);
        await pressToOk(stage);
        await waitForLevel(x32, 0);
        await delay(100);
        const writeCount = x32.faderWrites().length;
        await delay(300);
        assert.equal(x32.faderWrites().length, writeCount, "The first fade still runs");
        assert.equal(countSince(deck, mark, "showAlert"), 0, "The key shows an alert");
        return `the fader went from ${level} to 0, and no write came after that`;
      });
    },
  },
  {
    id: "out-of-range",
    action: "fade-fader",
    async run(stage) {
      const { deck, step } = stage;
      const x32 = await stage.startX32();
      const panel = await configureFade(stage, { port: x32.port, fade: musicUp });
      await step("Type the level 11", async () => {
        const mark = deck.mark();
        await panel.typeFadeValue("Level (dB)", "11");
        await waitUntil(
          "the panel shows the error",
          async () => (await panel.levelError()) === levelError,
        );
        assert.equal(countSince(deck, mark, "setSettings"), 0, "The panel saved the level");
        await panel.screenshot("level-11");
        return `the panel shows "${levelError}", and the host got no setSettings`;
      });
      await step("Type the level 0 and the duration 61", async () => {
        await panel.typeFadeValue("Level (dB)", "0");
        await waitUntil("the error goes away", async () => (await panel.levelError()) === "");
        const mark = deck.mark();
        await panel.typeFadeValue("Duration (s)", "61");
        await waitUntil(
          "the panel shows the error",
          async () => (await panel.durationError()) === durationError,
        );
        assert.equal(countSince(deck, mark, "setSettings"), 0, "The panel saved the duration");
        await panel.screenshot("duration-61");
        return `the panel shows "${durationError}", and the host got no setSettings`;
      });
    },
  },
  {
    id: "panel-reopen",
    action: "fade-fader",
    async run(stage) {
      const x32 = await stage.startX32();
      await configureFade(stage, { port: x32.port, fade: { levelDb: -7.5, durationSeconds: 1.5 } });
      await stage.step("Close the panel and open it again", async () => {
        const panel = await stage.openPanel();
        await waitUntil(`the panel shows ${x32Name}`, async () =>
          (await panel.deviceOptions()).includes(x32Name),
        );
        const shown = [
          await panel.selected("Device"),
          await panel.selected("Strip"),
          await panel.fadeValue("Level (dB)"),
          await panel.fadeValue("Duration (s)"),
        ];
        assert.deepEqual(shown, [x32Name, strip, "-7.5", "1.5"], "The panel lost a choice");
        return `the panel shows ${shown.join(", ")}`;
      });
    },
  },
  {
    id: "no-device",
    action: "fade-fader",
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
    action: "fade-fader",
    async run(stage) {
      const silent = await stage.startSilentConsole();
      await configureFade(stage, { port: silent.port, fade: musicUp });
      await stage.step("Press the key", async () => {
        const proof = await pressToAlert(stage.deck);
        assert.equal(countSince(stage.deck, 0, "showOk"), 0, "The key shows the OK mark");
        return `${proof}, and no showOk`;
      });
    },
  },
  {
    id: "multi-action",
    action: "fade-fader",
    isInMultiAction: true,
    async run(stage) {
      const { deck, step } = stage;
      const x32 = await stage.startX32();
      await configureFade(stage, { port: x32.port, fade: musicUp });
      await step("Press the Multi Action", async () => {
        const mark = deck.mark();
        await pressToOk(stage);
        const level = x32.faderLevel(faderAddress);
        assert.ok(level < zeroDbLevel / 2, `The fader is at ${level} at the OK mark`);
        await waitForLevel(x32, zeroDbLevel);
        assert.equal(countSince(deck, mark, "showAlert"), 0, "The key shows an alert");
        return `showOk with the fader at ${level}, then the fader is at ${zeroDbLevel}`;
      });
    },
  },
];
