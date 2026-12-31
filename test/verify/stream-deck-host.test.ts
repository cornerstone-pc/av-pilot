import { afterEach, describe, expect, it } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loopbackHost } from "../../verify/device-host";
import { startStreamDeckHost, type StreamDeckHost } from "../../verify/stream-deck-host";
import { waitUntil } from "../../verify/wait";

const cleanups: (() => Promise<void>)[] = [];

afterEach(async () => {
  for (const cleanup of cleanups.splice(0).toReversed()) {
    await cleanup();
  }
});

async function registerPlugin(deck: StreamDeckHost): Promise<unknown[]> {
  const folder = await mkdtemp(join(tmpdir(), "av-pilot-host-"));
  cleanups.push(() => rm(folder, { recursive: true }));
  cleanups.push(() => deck.stop(join(folder, "host-messages.jsonl")));
  const received: unknown[] = [];
  const socket = new WebSocket(`ws://${loopbackHost}:${deck.port}`);
  socket.addEventListener("message", ({ data }) => received.push(JSON.parse(String(data))));
  socket.addEventListener("open", () =>
    socket.send(JSON.stringify({ event: "registerPlugin", uuid: "plugin-1" })),
  );
  await waitUntil("the plugin registers", () => deck.isConnected("plugin"));
  return received;
}

describe("startStreamDeckHost", () => {
  const key = {
    action: "com.cornerstone-pc.av-pilot.mute-group",
    context: "key-1",
    device: "deck-1",
  };
  const payload = { settings: {}, controller: "Keypad", state: 0, resources: {} };

  it("sends the appear event and the press of a key on the deck", async () => {
    const deck = startStreamDeckHost("mute-group");
    const received = await registerPlugin(deck);
    deck.placeKey();
    deck.pressKey();
    await waitUntil("the plugin gets three events", () => received.length === 3);
    const keyPayload = {
      ...payload,
      isInMultiAction: false,
      coordinates: { column: 0, row: 0 },
    };
    expect(received).toEqual([
      { event: "willAppear", ...key, payload: keyPayload },
      { event: "keyDown", ...key, payload: keyPayload },
      { event: "keyUp", ...key, payload: keyPayload },
    ]);
  });

  it("replaces the key with a key of another action", async () => {
    const deck = startStreamDeckHost("recall-preset");
    const received = await registerPlugin(deck);
    deck.replaceKey("stream-view");
    await waitUntil("the plugin gets two events", () => received.length === 2);
    const appKey = { device: "deck-1" };
    expect(received).toMatchObject([
      { event: "willDisappear", ...appKey, action: "com.cornerstone-pc.av-pilot.recall-preset" },
      {
        event: "willAppear",
        ...appKey,
        action: "com.cornerstone-pc.av-pilot.stream-view",
        payload: { settings: {} },
      },
    ]);
    expect(deck.action()).toBe("stream-view");
  });

  it("presses the chosen key of two keys on the deck", async () => {
    const deck = startStreamDeckHost("mic-state");
    const received = await registerPlugin(deck);
    deck.addKey("mute-group");
    deck.chooseKey("mic-state");
    deck.pressKey();
    await waitUntil("the plugin gets three events", () => received.length === 3);
    expect(received).toMatchObject([
      { event: "willAppear", action: "com.cornerstone-pc.av-pilot.mute-group" },
      { event: "keyDown", action: "com.cornerstone-pc.av-pilot.mic-state", context: "key-1" },
      { event: "keyUp", action: "com.cornerstone-pc.av-pilot.mic-state", context: "key-1" },
    ]);
  });

  it("sends the appear event and the press of a child of a Multi Action", async () => {
    const deck = startStreamDeckHost("mute-group", { isInMultiAction: true });
    const received = await registerPlugin(deck);
    deck.placeKey();
    deck.pressKey();
    await waitUntil("the plugin gets three events", () => received.length === 3);
    const childPayload = { ...payload, isInMultiAction: true };
    const pressPayload = { ...childPayload, userDesiredState: 0 };
    expect(received).toEqual([
      { event: "willAppear", ...key, payload: childPayload },
      { event: "keyDown", ...key, payload: pressPayload },
      { event: "keyUp", ...key, payload: pressPayload },
    ]);
  });
});
