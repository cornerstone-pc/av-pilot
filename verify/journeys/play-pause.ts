import assert from "node:assert/strict";
import { playlists } from "../fakes";
import type { Panel } from "../panel";
import type { Journey, Stage } from "../stage";
import { waitUntil } from "../wait";
import { openSignedInPanel } from "./play-at-timestamp";
import { addSpotify, spotifyName, waitForStatus } from "./spotify-sign-in";
import { countSince, pressToAlert } from "./volunteer";

type Mode = "Play" | "Pause" | "Toggle";
type PressProof = { requests: string[]; isPlaying: boolean };

const readRequest = "GET /v1/me/player";
const playRequest = "PUT /v1/me/player/play";
const pauseRequest = "PUT /v1/me/player/pause";
const positionMs = 42_000;

async function configureKey({ deck, step }: Stage, panel: Panel, mode: Mode): Promise<void> {
  await step(`Pick the device and ${mode}`, async () => {
    const choices = [
      ["Device", spotifyName],
      ["Mode", mode],
    ] as const;
    for (const [field, label] of choices) {
      if ((await panel.selected(field)) !== label) {
        const mark = deck.mark();
        await panel.pick(field, label);
        await waitUntil(
          "the host gets setSettings",
          () => countSince(deck, mark, "setSettings") > 0,
        );
      }
    }
    await panel.screenshot("key-settings");
    return "the host got setSettings";
  });
}

async function loadSong({ spotify, step }: Stage, isPlaying: boolean): Promise<void> {
  const state = isPlaying ? "Play" : "Pause";
  await step(`${state} a song in the Spotify app`, async () => {
    const [playlist] = playlists;
    const track = playlist?.tracks[1];
    assert.ok(playlist !== undefined && track !== undefined, "The fake has no song");
    spotify.setPlayback({
      contextUri: `spotify:playlist:${playlist.id}`,
      track,
      positionMs,
      isPlaying,
    });
    return `the fake has ${track.name} at ${positionMs} ms`;
  });
}

async function pressToOk({ deck, spotify }: Stage, requests: string[]): Promise<string> {
  const mark = deck.mark();
  const first = spotify.playerRequests().length;
  deck.pressKey();
  await waitUntil("the host gets showOk", () => countSince(deck, mark, "showOk") > 0);
  assert.equal(countSince(deck, mark, "showAlert"), 0, "The key shows an alert");
  assert.deepEqual(spotify.playerRequests().slice(first), requests, "The requests differ");
  return `showOk and no alert, ${requests.join(", then ")}`;
}

async function pressToPlayback(
  stage: Stage,
  action: string,
  { requests, isPlaying }: PressProof,
): Promise<void> {
  await stage.step(action, async () => {
    const before = stage.spotify.playback();
    assert.ok(before !== null, "The fake has no song");
    const proof = await pressToOk(stage, requests);
    assert.deepEqual(stage.spotify.playback(), { ...before, isPlaying }, "The playback differs");
    const state = isPlaying ? "plays" : "is paused";
    return `${proof}, and the same track ${state} at ${before.positionMs} ms`;
  });
}

async function pressToReason(stage: Stage, reason: string): Promise<void> {
  const { deck, step, readPluginLog } = stage;
  await step("Press the key", async () => {
    const proof = await pressToAlert(deck);
    assert.equal(countSince(deck, 0, "showOk"), 0, "The key shows the OK mark");
    const findLine = async (): Promise<string | undefined> =>
      (await readPluginLog())
        .split("\n")
        .find((line) => line.includes("Play or Pause failed") && line.includes(reason));
    await waitUntil(`the log shows ${reason}`, async () => (await findLine()) !== undefined);
    return `${proof}, and the log shows ${(await findLine())?.trim()}`;
  });
}

export const playPauseJourneys: Journey[] = [
  {
    id: "pause",
    action: "play-pause",
    async run(stage) {
      await configureKey(stage, await openSignedInPanel(stage), "Pause");
      await loadSong(stage, true);
      await pressToPlayback(stage, "Press the key", { requests: [pauseRequest], isPlaying: false });
      await pressToPlayback(stage, "Press the key again", {
        requests: [pauseRequest, readRequest],
        isPlaying: false,
      });
    },
  },
  {
    id: "play",
    action: "play-pause",
    async run(stage) {
      await configureKey(stage, await openSignedInPanel(stage), "Play");
      await loadSong(stage, false);
      await pressToPlayback(stage, "Press the key", { requests: [playRequest], isPlaying: true });
      await pressToPlayback(stage, "Press the key again", {
        requests: [playRequest, readRequest],
        isPlaying: true,
      });
    },
  },
  {
    id: "toggle",
    action: "play-pause",
    async run(stage) {
      await configureKey(stage, await openSignedInPanel(stage), "Toggle");
      await loadSong(stage, true);
      await pressToPlayback(stage, "Press the key", {
        requests: [readRequest, pauseRequest],
        isPlaying: false,
      });
      await pressToPlayback(stage, "Press the key again", {
        requests: [readRequest, playRequest],
        isPlaying: true,
      });
    },
  },
  {
    id: "pause-nothing",
    action: "play-pause",
    async run(stage) {
      const { spotify, step } = stage;
      await configureKey(stage, await openSignedInPanel(stage), "Pause");
      await step("Press the key with no song in the Spotify app", async () => {
        const proof = await pressToOk(stage, [pauseRequest, readRequest]);
        assert.equal(spotify.playback(), null, "The fake has a song");
        return proof;
      });
      await step("Close the Spotify app and press the key", async () => {
        spotify.setConditions({ devices: [] });
        return await pressToOk(stage, [pauseRequest]);
      });
    },
  },
  {
    id: "no-active-device",
    action: "play-pause",
    async run(stage) {
      await configureKey(stage, await openSignedInPanel(stage), "Play");
      stage.spotify.setConditions({ devices: [] });
      await pressToReason(stage, "no-active-device");
    },
  },
  {
    id: "no-premium",
    action: "play-pause",
    async run(stage) {
      await configureKey(stage, await openSignedInPanel(stage), "Pause");
      stage.spotify.setConditions({ isPremium: false });
      await pressToReason(stage, "PREMIUM_REQUIRED");
    },
  },
  {
    id: "not-signed-in",
    action: "play-pause",
    async run(stage) {
      const panel = await stage.openPanel();
      await stage.step("Add a Spotify device", () => addSpotify(panel));
      await configureKey(stage, panel, "Toggle");
      await pressToReason(stage, "not-signed-in");
      assert.deepEqual(stage.spotify.requests(), [], "Spotify got a request");
    },
  },
  {
    id: "sign-in-ended",
    action: "play-pause",
    async run(stage) {
      const panel = await openSignedInPanel(stage);
      await configureKey(stage, panel, "Pause");
      stage.spotify.endSignIns();
      await pressToReason(stage, "sign-in-ended");
      await stage.step("Look at the open panel", async () => {
        const status = await waitForStatus(panel, "Not signed in");
        return `the panel shows "${status}"`;
      });
    },
  },
  {
    id: "panel-reopen",
    action: "play-pause",
    async run(stage) {
      await configureKey(stage, await openSignedInPanel(stage), "Toggle");
      await stage.step("Close the panel and open it again", async () => {
        const panel = await stage.openPanel();
        await waitUntil(`the panel shows ${spotifyName}`, async () =>
          (await panel.deviceOptions()).includes(spotifyName),
        );
        const shown = [await panel.selected("Device"), await panel.selected("Mode")];
        assert.deepEqual(shown, [spotifyName, "Toggle"], "The panel lost a choice");
        return `the panel shows ${shown.join(", ")}`;
      });
    },
  },
  {
    id: "multi-action",
    action: "play-pause",
    isInMultiAction: true,
    async run(stage) {
      const panel = await openSignedInPanel(stage);
      await configureKey(stage, panel, "Pause");
      await loadSong(stage, true);
      await pressToPlayback(stage, "Press the Multi Action", {
        requests: [pauseRequest],
        isPlaying: false,
      });
      await configureKey(stage, panel, "Play");
      await pressToPlayback(stage, "Press the Multi Action again", {
        requests: [playRequest],
        isPlaying: true,
      });
    },
  },
];
