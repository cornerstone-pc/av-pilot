import assert from "node:assert/strict";
import type { Panel } from "../panel";
import type { Journey, Stage } from "../stage";
import { waitUntil } from "../wait";
import { addSpotify, signIn, spotifyName, waitForStatus } from "./spotify-sign-in";
import { countSince, pressToAlert } from "./volunteer";

type KeyPlan = { startTime?: string; playbackDevice?: string };
type PlayProof = { positionMs: number; url?: string };

const playlistUri = "spotify:playlist:OfferingPlaylist000001";
const trackUri = "spotify:track:OfferingSong0000000002";
const playlistLink = "https://open.spotify.com/playlist/OfferingPlaylist000001";
const trackLink = "https://open.spotify.com/track/OfferingSong0000000002";
const fakeTokenPattern = /[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}/;
const reportedDevices = ["Active device", "Booth Mac", "Lobby Mac"];
const linkErrors = {
  "Playlist link": "Paste the link of a Spotify playlist.",
  "Track link": "Paste the link of a Spotify track.",
  "Start time": "Type a start time such as 1:15, or leave it empty.",
};

export async function openSignedInPanel(stage: Stage): Promise<Panel> {
  const panel = await stage.openPanel();
  await stage.step("Add a Spotify device", () => addSpotify(panel));
  await stage.step("Sign in", () => signIn(stage, panel));
  return panel;
}

async function waitForPlaybackDevices(panel: Panel, options: string[]): Promise<void> {
  await waitUntil(
    `the panel offers ${options.join(", ")}`,
    async () => (await panel.playbackDeviceOptions()).join() === options.join(),
  );
}

async function configureKey(
  { deck, step }: Stage,
  panel: Panel,
  { startTime = "", playbackDevice }: KeyPlan = {},
): Promise<void> {
  await step("Pick the device and paste both links", async () => {
    const mark = deck.mark();
    await panel.pick("Device", spotifyName);
    await panel.typeSongText("Playlist link", `${playlistLink}?si=abc`);
    await panel.typeSongText("Track link", trackLink.replace("/track/", "/intl-de/track/"));
    await waitUntil("the host gets setSettings", () => countSince(deck, mark, "setSettings") > 0);
    return "the host got setSettings";
  });
  if (startTime !== "") {
    await step(`Type the start time ${startTime}`, async () => {
      const mark = deck.mark();
      await panel.typeSongText("Start time", startTime);
      await waitUntil("the host gets setSettings", () => countSince(deck, mark, "setSettings") > 0);
      return "the host got setSettings";
    });
  }
  if (playbackDevice !== undefined) {
    await step(`Pick the playback device ${playbackDevice}`, async () => {
      await waitForPlaybackDevices(panel, reportedDevices);
      const mark = deck.mark();
      await panel.pick("Playback device", playbackDevice);
      await waitUntil("the host gets setSettings", () => countSince(deck, mark, "setSettings") > 0);
      return `the panel offers ${reportedDevices.join(", ")}, and the host got setSettings`;
    });
  }
  await panel.screenshot("key-settings");
}

async function pressToPlay(
  { deck, spotify, step }: Stage,
  { positionMs, url = "/v1/me/player/play" }: PlayProof,
): Promise<void> {
  await step("Press the key", async () => {
    const mark = deck.mark();
    deck.pressKey();
    await waitUntil("the host gets showOk", () => countSince(deck, mark, "showOk") > 0);
    assert.equal(countSince(deck, mark, "showAlert"), 0, "The key shows an alert");
    const body = JSON.stringify({
      context_uri: playlistUri,
      offset: { uri: trackUri },
      position_ms: positionMs,
    });
    assert.deepEqual(spotify.playRequests(), [{ url, body }], "The play requests differ");
    const playback = spotify.playback();
    assert.deepEqual(
      [playback?.contextUri, playback?.track.uri, playback?.positionMs, playback?.isPlaying],
      [playlistUri, trackUri, positionMs, true],
      "The playback differs",
    );
    return `showOk, PUT ${url} ${body}, and the fake plays the track at ${positionMs} ms`;
  });
}

async function pressToReason(stage: Stage, reason: string): Promise<void> {
  const { deck, spotify, step, readPluginLog } = stage;
  await step("Press the key", async () => {
    const proof = await pressToAlert(deck);
    assert.equal(countSince(deck, 0, "showOk"), 0, "The key shows the OK mark");
    assert.equal(spotify.playback(), null, "The fake plays a track");
    const findLine = async (): Promise<string | undefined> =>
      (await readPluginLog())
        .split("\n")
        .find((line) => line.includes("Play at Timestamp failed") && line.includes(reason));
    await waitUntil(`the log shows ${reason}`, async () => (await findLine()) !== undefined);
    assert.doesNotMatch(await readPluginLog(), fakeTokenPattern, "The log has a token");
    return `${proof}, and the log shows ${(await findLine())?.trim()}`;
  });
}

function typeBadText(id: string, field: keyof typeof linkErrors, text: string): Journey {
  return {
    id,
    action: "play-at-timestamp",
    async run(stage) {
      const { deck, step } = stage;
      const panel = await openSignedInPanel(stage);
      await configureKey(stage, panel);
      await step(`Type "${text}" in the field ${field}`, async () => {
        const mark = deck.mark();
        await panel.typeSongText(field, text);
        await waitUntil(
          "the panel shows the error",
          async () => (await panel.songError(field)) === linkErrors[field],
        );
        assert.equal(countSince(deck, mark, "setSettings"), 0, "The panel saved the text");
        await panel.screenshot("error");
        return `the panel shows "${linkErrors[field]}", and the host got no setSettings`;
      });
    },
  };
}

export const playAtTimestampJourneys: Journey[] = [
  {
    id: "start-time",
    action: "play-at-timestamp",
    async run(stage) {
      await configureKey(stage, await openSignedInPanel(stage), { startTime: "1:15" });
      await pressToPlay(stage, { positionMs: 75_000 });
    },
  },
  {
    id: "no-start-time",
    action: "play-at-timestamp",
    async run(stage) {
      await configureKey(stage, await openSignedInPanel(stage));
      await pressToPlay(stage, { positionMs: 0 });
    },
  },
  {
    id: "playback-device",
    action: "play-at-timestamp",
    async run(stage) {
      const panel = await openSignedInPanel(stage);
      await configureKey(stage, panel, { playbackDevice: "Lobby Mac" });
      await pressToPlay(stage, { positionMs: 0, url: "/v1/me/player/play?device_id=lobby-mac" });
    },
  },
  {
    id: "not-signed-in",
    action: "play-at-timestamp",
    async run(stage) {
      const panel = await stage.openPanel();
      await stage.step("Add a Spotify device", () => addSpotify(panel));
      await configureKey(stage, panel);
      await pressToReason(stage, "not-signed-in");
      assert.deepEqual(stage.spotify.requests(), [], "Spotify got a request");
    },
  },
  {
    id: "sign-in-ended",
    action: "play-at-timestamp",
    async run(stage) {
      const panel = await openSignedInPanel(stage);
      await configureKey(stage, panel);
      stage.spotify.endSignIns();
      await pressToReason(stage, "sign-in-ended");
      await stage.step("Look at the open panel", async () => {
        const status = await waitForStatus(panel, "Not signed in");
        return `the panel shows "${status}"`;
      });
    },
  },
  {
    id: "no-active-device",
    action: "play-at-timestamp",
    async run(stage) {
      await configureKey(stage, await openSignedInPanel(stage));
      stage.spotify.setConditions({ devices: [] });
      await pressToReason(stage, "no-active-device");
    },
  },
  {
    id: "no-premium",
    action: "play-at-timestamp",
    async run(stage) {
      await configureKey(stage, await openSignedInPanel(stage));
      stage.spotify.setConditions({ isPremium: false });
      await pressToReason(stage, "PREMIUM_REQUIRED");
    },
  },
  typeBadText("bad-playlist-link", "Playlist link", trackLink),
  typeBadText("bad-track-link", "Track link", "Offering Song 2"),
  typeBadText("bad-start-time", "Start time", "1:75"),
  {
    id: "panel-reopen",
    action: "play-at-timestamp",
    async run(stage) {
      const { spotify, step, openPanel } = stage;
      await configureKey(stage, await openSignedInPanel(stage), {
        startTime: "1:15",
        playbackDevice: "Lobby Mac",
      });
      const assertFields = async (panel: Panel, playbackDevice: string): Promise<string> => {
        const shown = [
          await panel.selected("Device"),
          await panel.songText("Playlist link"),
          await panel.songText("Track link"),
          await panel.songText("Start time"),
          await panel.selected("Playback device"),
        ];
        assert.deepEqual(
          shown,
          [spotifyName, playlistLink, trackLink, "1:15", playbackDevice],
          "The panel lost a choice",
        );
        return `the panel shows ${shown.join(", ")}`;
      };
      await step("Close the panel and open it again", async () => {
        const panel = await openPanel();
        await waitForPlaybackDevices(panel, reportedDevices);
        return await assertFields(panel, "Lobby Mac");
      });
      await step("Open the panel when Spotify does not report the device", async () => {
        const savedOption = "lobby-mac (not reported by Spotify)";
        spotify.setConditions({
          devices: [{ id: "booth-mac", name: "Booth Mac", isActive: true }],
        });
        const panel = await openPanel();
        await waitForPlaybackDevices(panel, ["Active device", "Booth Mac", savedOption]);
        return await assertFields(panel, savedOption);
      });
    },
  },
];
