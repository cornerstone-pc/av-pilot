import assert from "node:assert/strict";
import { openUdpClient } from "../../test/fakes/clients";
import type { X32Fake } from "../device-fakes";
import { loopbackHost } from "../device-host";
import type { Panel } from "../panel";
import type { ActionName } from "../plugin-folder";
import type { Stage } from "../stage";
import type { StreamDeckHost } from "../stream-deck-host";
import { waitUntil } from "../wait";

type MuteState = 0 | 1;
type MuteChoice = { device: string; mode: "Mute" | "Unmute" | "Toggle" } & (
  { group: number } | { strip: string }
);
type RecorderChoice = { device: string; mode: "Record" | "Stop" | "Toggle" };
type KeyChoice = MuteChoice | RecorderChoice;
type KeyPress = { deck: StreamDeckHost; x32: X32Fake; state: MuteState };
type MuteTarget = { name: string; packet: string; isMuted: () => boolean };

export const x32Name = "Main X32";

export function muteGroupPacket(group: number, state: MuteState): string {
  return Buffer.from(
    `/config/mute/${group}\0\0,i\0\0\0\0\0${state === 1 ? "\x01" : "\0"}`,
  ).toString("hex");
}

export function countSince(deck: StreamDeckHost, mark: number, event: string): number {
  return deck.receivedSince(mark).filter((message) => message.event === event).length;
}

const stateImageNames: Partial<Record<ActionName, [string, string]>> = {
  recorder: ["idle", "recording"],
  "one-speaker": ["off", "on"],
};

export function stateImage(deck: StreamDeckHost, state: 0 | 1): string {
  const action = deck.action();
  const [offImage, onImage] = stateImageNames[action] ?? ["live", "muted"];
  return `imgs/actions/${action}/${state === 1 ? onImage : offImage}.png`;
}

export function lastImage(deck: StreamDeckHost, mark: number): string | undefined {
  return deck
    .receivedSince(mark)
    .flatMap((message) => (message.event === "setImage" ? [message.payload.image] : []))
    .at(-1);
}

export async function waitForImage(
  deck: StreamDeckHost,
  mark: number,
  image: string,
): Promise<void> {
  await waitUntil(`the host gets setImage ${image}`, () => lastImage(deck, mark) === image);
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
  [field, label]: ["Device" | "Group" | "Strip" | "Mode", string],
  answer: "setImage" | "showAlert",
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
  choice: KeyChoice,
  answer: "setImage" | "showAlert" = "setImage",
): Promise<string> {
  await pickField(deck, panel, ["Device", choice.device], answer);
  if ("strip" in choice) {
    await pickField(deck, panel, ["Strip", choice.strip], answer);
  }
  if ("group" in choice) {
    await pickField(deck, panel, ["Group", String(choice.group)], answer);
  }
  await pickField(deck, panel, ["Mode", choice.mode], answer);
  await panel.screenshot("key-settings");
  return `the host got setSettings, and the plugin answered with ${answer}`;
}

export async function changeAtConsole(
  { deck }: Stage,
  x32: X32Fake,
  { packet, state }: { packet: string; state: MuteState },
): Promise<string> {
  await waitUntil("the plugin subscribes to the X32", x32.hasSubscriber);
  const image = stateImage(deck, state);
  const mark = deck.mark();
  const console = await openUdpClient(x32.port);
  console.send(Buffer.from(packet, "hex"));
  await waitForImage(deck, mark, image);
  await console.close();
  return `the host got setImage ${image} with no key press`;
}

export async function restartToState(
  { deck, restartPlugin }: Stage,
  state: 0 | 1,
): Promise<string> {
  const image = stateImage(deck, state);
  const mark = deck.mark();
  const proof = await restartPlugin();
  await waitForImage(deck, mark, image);
  return `${proof}, and the host got setImage ${image} with no key press`;
}

export async function pressToMuteState(
  { deck, x32, state }: KeyPress,
  { name, packet, isMuted }: MuteTarget,
): Promise<string> {
  const image = stateImage(deck, state);
  const mark = deck.mark();
  const firstPacket = x32.packetCount();
  deck.pressKey();
  await waitForImage(deck, mark, image);
  assert.deepEqual(x32.writesSince(firstPacket), [packet], "The packets at the X32 differ");
  assert.equal(isMuted(), state === 1, `The state of ${name} at the X32 differs`);
  assert.equal(countSince(deck, mark, "showAlert"), 0, "The key shows an alert");
  return `packet ${packet}, ${name} is ${state === 1 ? "muted" : "live"}, setImage ${image}`;
}

export async function pressToState({
  group,
  ...press
}: KeyPress & { group: number }): Promise<string> {
  return await pressToMuteState(press, {
    name: `group ${group}`,
    packet: muteGroupPacket(group, press.state),
    isMuted: () => press.x32.isMuteGroupActive(group),
  });
}

export async function pressToAlert(deck: StreamDeckHost): Promise<string> {
  const mark = deck.mark();
  deck.pressKey();
  await waitUntil("the host gets showAlert", () => countSince(deck, mark, "showAlert") > 0);
  assert.equal(lastImage(deck, mark), undefined, "The key changes its image");
  return "showAlert, and no setImage";
}
