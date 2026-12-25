import assert from "node:assert/strict";
import type { X32Fake } from "../device-fakes";
import { loopbackHost } from "../device-host";
import type { Panel } from "../panel";
import type { Stage } from "../stage";
import type { StreamDeckHost } from "../stream-deck-host";
import { waitUntil } from "../wait";

type MuteState = 0 | 1;
type KeyChoice = { device: string; group: number; mode: "Mute" | "Unmute" | "Toggle" };
type KeyPress = { deck: StreamDeckHost; x32: X32Fake; group: number; state: MuteState };

export const x32Name = "Main X32";

export function muteGroupPacket(group: number, state: MuteState): string {
  return Buffer.from(
    `/config/mute/${group}\0\0,i\0\0\0\0\0${state === 1 ? "\x01" : "\0"}`,
  ).toString("hex");
}

export function countSince(deck: StreamDeckHost, mark: number, event: string): number {
  return deck.receivedSince(mark).filter((message) => message.event === event).length;
}

export function lastState(deck: StreamDeckHost, mark: number): number | undefined {
  return deck
    .receivedSince(mark)
    .flatMap((message) => (message.event === "setState" ? [message.payload.state] : []))
    .at(-1);
}

export async function addX32(panel: Panel, name: string, port: number): Promise<string> {
  await panel.fillDevice({ type: "X32 mixer", name, host: loopbackHost, port });
  await panel.save();
  const line = `${name}\nX32, ${loopbackHost}, port ${port}`;
  await waitUntil(`the list shows ${name}`, async () =>
    (await panel.listedDevices()).includes(line),
  );
  await waitUntil("the form is empty again", async () => (await panel.formName()) === "");
  return `the list shows ${line.replace("\n", ": ")}`;
}

async function pickField(
  deck: StreamDeckHost,
  panel: Panel,
  [field, label]: ["Device" | "Group" | "Mode", string],
  answer: "setState" | "showAlert",
): Promise<void> {
  if ((await panel.selected(field)) === label) {
    return;
  }
  const mark = deck.mark();
  await panel.pick(field, label);
  await waitUntil(
    `the plugin sends ${answer} after the pick of ${field} ${label}`,
    () => countSince(deck, mark, answer) > 0,
  );
}

export async function configureKey(
  { deck }: Stage,
  panel: Panel,
  { device, group, mode }: KeyChoice,
  answer: "setState" | "showAlert" = "setState",
): Promise<string> {
  await pickField(deck, panel, ["Device", device], answer);
  await pickField(deck, panel, ["Group", String(group)], answer);
  await pickField(deck, panel, ["Mode", mode], answer);
  await panel.screenshot("key-settings");
  return `the host got setSettings, and the plugin answered with ${answer}`;
}

export async function pressToState({ deck, x32, group, state }: KeyPress): Promise<string> {
  const mark = deck.mark();
  const firstPacket = x32.packetCount();
  deck.pressKey();
  await waitUntil(`the host gets setState ${state}`, () => lastState(deck, mark) === state);
  const packet = muteGroupPacket(group, state);
  assert.deepEqual(x32.writesSince(firstPacket), [packet], "The packets at the X32 differ");
  assert.equal(x32.isMuteGroupActive(group), state === 1, "The mute group of the X32 differs");
  assert.equal(countSince(deck, mark, "showAlert"), 0, "The key shows an alert");
  return `packet ${packet}, group ${group} is ${state === 1 ? "muted" : "live"}, setState ${state}`;
}

export async function pressToAlert(deck: StreamDeckHost): Promise<string> {
  const mark = deck.mark();
  deck.pressKey();
  await waitUntil("the host gets showAlert", () => countSince(deck, mark, "showAlert") > 0);
  assert.equal(lastState(deck, mark), undefined, "The key changes its state");
  return "showAlert, and no setState";
}
