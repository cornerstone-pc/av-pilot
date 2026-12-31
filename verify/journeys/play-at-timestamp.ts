import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { z } from "zod";
import type { Panel } from "../panel";
import { playlists } from "../fakes";
import type { Journey, Stage } from "../stage";
import { waitUntil } from "../wait";
import { addSpotify, signIn, spotifyName, waitForStatus } from "./spotify-sign-in";
import { countSince, pressToAlert } from "./volunteer";

type KeyPlan = { startTime?: string; playbackDevice?: string };
type PlayProof = { positionMs: number; url?: string };

const playlistUri = "spotify:playlist:OfferingPlaylist000001";
const trackUri = "spotify:track:OfferingSong0000000002";
const greetingPlaylistUri = "spotify:playlist:GreetingPlaylist000001";
const offeringName = "Offering Playlist";
const greetingName = "Greeting Playlist";
const playlistNames = [offeringName, greetingName, "Closing Playlist"];
const savedPlaylistOption = "Saved playlist (not in the list)";
const playlistSignInText = "Sign in to see the playlists.";
const manyPlaylists = Array.from({ length: 60 }, (_, index) => ({
  id: `ManyPlaylist${String(index + 1).padStart(10, "0")}`,
  name: `Playlist ${index + 1}`,
  tracks: [],
}));
const trackName = "Offering Song 2";
const greetingTrackUri = "spotify:track:GreetingSong0000000001";
const greetingSongNames = ["Greeting Song 1", "Greeting Song 2"];
const savedSongOption = "Saved song (not in the playlist)";
const offeringSongs = playlists[0]?.tracks ?? [];
const offeringSongNames = ["Offering Song 1", "Offering Song 2", "Offering Song 3"];
const addedSong = {
  uri: "spotify:track:OfferingSong0000000004",
  name: "Offering Song 4",
  durationMs: 210_000,
};
const longPlaylist = Array.from({ length: 25 }, (_, index) => ({
  uri: `spotify:track:OfferingSong${String(index + 1).padStart(10, "0")}`,
  name: `Offering Song ${index + 1}`,
  durationMs: 180_000,
}));
const longPlaylistNames = longPlaylist.map(({ name }) => name);
const savedSongSchema = z.object({ playlistUri: z.string(), trackUri: z.string() });
const savedStartTimesSchema = z.object({ startTimesMs: z.record(z.string(), z.number()) });
const randomPressCount = 20;
const quietMs = 500;
const maxPressesToAddedSong = 100;
const fakeTokenPattern = /[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}/;
const reportedDevices = ["Active device", "Booth Mac", "Lobby Mac"];
const startTimeError = "Type a start time such as 1:15, or leave it empty.";
const lateStartError = "Type a start time before the end of the song at 3:00.";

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

async function waitForPlaylists(panel: Panel, names: string[]): Promise<void> {
  await waitUntil(
    `the dropdown shows ${names.join(", ")}`,
    async () => (await panel.choices("Playlist")).join() === names.join(),
  );
}

async function pickPlaylist(panel: Panel, name: string): Promise<void> {
  await waitForPlaylists(panel, playlistNames);
  await panel.pick("Playlist", name);
}

async function waitForTracks(panel: Panel, names: string[]): Promise<void> {
  await waitUntil(
    `the dropdown Track shows ${names.join(", ")}`,
    async () => (await panel.choices("Track")).join() === names.join(),
  );
}

function songRequests({ spotify }: Stage): string[] {
  return spotify.requests().filter((request) => request.startsWith("GET /v1/playlists/"));
}

function readSavedSong({ deck }: Stage, mark: number): z.infer<typeof savedSongSchema> {
  const saved = deck.receivedSince(mark).findLast((message) => message.event === "setSettings");
  return savedSongSchema.parse(saved?.payload);
}

function playlistRequests({ spotify }: Stage): string[] {
  return spotify.requests().filter((request) => request.startsWith("GET /v1/me/playlists"));
}

async function configureKey(
  { deck, step }: Stage,
  panel: Panel,
  { startTime = "", playbackDevice }: KeyPlan = {},
): Promise<void> {
  await step("Pick the device, the playlist, and the track", async () => {
    const mark = deck.mark();
    await panel.pick("Device", spotifyName);
    await pickPlaylist(panel, offeringName);
    await panel.pick("Track", trackName);
    await waitUntil("the host gets setSettings", () => countSince(deck, mark, "setSettings") > 0);
    return "the host got setSettings";
  });
  if (startTime !== "") {
    await step(`Type the start time ${startTime}`, async () => {
      const mark = deck.mark();
      await panel.typeStartTime(startTime);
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

async function signOut({ step }: Stage, panel: Panel): Promise<void> {
  await step("Choose Sign out", async () => {
    await panel.signOut(spotifyName);
    return `the panel shows "${await waitForStatus(panel, "Not signed in")}"`;
  });
}

function typeBadStartTime(id: string, text: string, error: string): Journey {
  return {
    id,
    action: "play-at-timestamp",
    async run(stage) {
      const { deck, step } = stage;
      const panel = await openSignedInPanel(stage);
      await configureKey(stage, panel);
      await step(`Type "${text}" in the field Start time`, async () => {
        const mark = deck.mark();
        await panel.typeStartTime(text);
        await waitUntil(
          "the panel shows the error",
          async () => (await panel.startTimeError()) === error,
        );
        assert.equal(countSince(deck, mark, "setSettings"), 0, "The panel saved the text");
        await panel.screenshot("error");
        return `the panel shows "${error}", and the host got no setSettings`;
      });
    },
  };
}

async function waitForSongs(panel: Panel, names: string[]): Promise<void> {
  await waitUntil(
    `the panel lists ${names.join(", ")}`,
    async () => (await panel.listedSongs()).join() === names.join(),
  );
}

function readSavedStartTimes({ deck }: Stage, mark: number): Record<string, number> {
  const saved = deck.receivedSince(mark).findLast((message) => message.event === "setSettings");
  return savedStartTimesSchema.parse(saved?.payload).startTimesMs;
}

async function assertSongPage(panel: Panel, names: string[], numbers: string): Promise<string> {
  await waitForSongs(panel, names);
  assert.equal(await panel.songNumbers(), numbers, "The line of the page differs");
  return `the panel lists ${names.join(", ")}, and shows "${numbers}"`;
}

async function configureRandomKey(
  { deck, step }: Stage,
  panel: Panel,
  songNames = offeringSongNames,
): Promise<void> {
  await step("Pick the device, the playlist, and Random song", async () => {
    await panel.pick("Device", spotifyName);
    await pickPlaylist(panel, offeringName);
    const mark = deck.mark();
    await panel.pick("Song", "Random song");
    await waitUntil("the host gets setSettings", () => countSince(deck, mark, "setSettings") > 0);
    await waitForSongs(panel, songNames);
    return `the host got setSettings, and the panel lists ${songNames.join(", ")}`;
  });
  await step("Type the start time 0:45 for Offering Song 2", async () => {
    const mark = deck.mark();
    await panel.typeSongStartTime("Offering Song 2", "0:45");
    await waitUntil("the host gets setSettings", () => countSince(deck, mark, "setSettings") > 0);
    return "the host got setSettings";
  });
  await panel.screenshot("key-settings");
}

function readPlayedSong(body: string): string {
  const { offset, position_ms } = JSON.parse(body);
  return `${offset.uri} at ${position_ms} ms`;
}

async function pressForSong({ deck, spotify }: Stage): Promise<string> {
  const mark = deck.mark();
  const requestCount = spotify.playRequests().length;
  deck.pressKey();
  await waitUntil("the host gets showOk", () => countSince(deck, mark, "showOk") > 0);
  assert.equal(countSince(deck, mark, "showAlert"), 0, "The key shows an alert");
  const requests = spotify.playRequests().slice(requestCount);
  assert.equal(requests.length, 1, "One press sends one play request");
  return requests.map(({ body }) => readPlayedSong(body)).join();
}

async function pressManyTimes(stage: Stage): Promise<string[]> {
  const played: string[] = [];
  for (let press = 0; press < randomPressCount; press += 1) {
    played.push(await pressForSong(stage));
  }
  return [...new Set(played)].sort();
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
      const panel = await openSignedInPanel(stage);
      await configureKey(stage, panel);
      await signOut(stage, panel);
      const requestCount = stage.spotify.requests().length;
      await pressToReason(stage, "not-signed-in");
      assert.equal(stage.spotify.requests().length, requestCount, "Spotify got a request");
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
  typeBadStartTime("bad-start-time", "1:75", startTimeError),
  {
    id: "playlist-list",
    action: "play-at-timestamp",
    async run(stage) {
      const { deck, step } = stage;
      const panel = await stage.openPanel();
      await step("Add a Spotify device", () => addSpotify(panel));
      await step("Pick the device with no sign-in", async () => {
        await panel.pick("Device", spotifyName);
        assert.equal(await panel.playlistSignInLine(), playlistSignInText, "The line differs");
        return `the panel shows "${playlistSignInText}"`;
      });
      await step("Sign in", () => signIn(stage, panel));
      await step("Look at the dropdown Playlist", async () => {
        await waitForPlaylists(panel, playlistNames);
        assert.equal(await panel.playlistSignInLine(), "", "The panel still asks for the sign-in");
        const request = "GET /v1/me/playlists?limit=50&offset=0";
        const requests = [...new Set(playlistRequests(stage))];
        assert.deepEqual(requests, [request], "The playlist requests differ");
        return `the dropdown shows ${playlistNames.join(", ")}, and the fake got ${request}`;
      });
      await step(`Pick ${greetingName} and its first song`, async () => {
        const mark = deck.mark();
        await pickPlaylist(panel, greetingName);
        await panel.pick("Track", "Greeting Song 1");
        await waitUntil(
          "the host gets setSettings",
          () => countSince(deck, mark, "setSettings") > 0,
        );
        const { playlistUri: savedUri } = readSavedSong(stage, mark);
        assert.equal(savedUri, greetingPlaylistUri, "The saved playlist differs");
        await panel.screenshot("key-settings");
        return `the host got setSettings with the playlistUri ${savedUri}`;
      });
    },
  },
  {
    id: "playlist-pages",
    action: "play-at-timestamp",
    async run(stage) {
      stage.spotify.setPlaylists(manyPlaylists);
      const panel = await openSignedInPanel(stage);
      await stage.step("Pick the device of an account with 60 playlists", async () => {
        await panel.pick("Device", spotifyName);
        await waitForPlaylists(
          panel,
          manyPlaylists.map(({ name }) => name),
        );
        const requests = playlistRequests(stage);
        assert.deepEqual(
          requests,
          ["GET /v1/me/playlists?limit=50&offset=0", "GET /v1/me/playlists?limit=50&offset=50"],
          "The playlist requests differ",
        );
        return `the dropdown has 60 entries, and the fake got ${requests.join(", then ")}`;
      });
    },
  },
  {
    id: "playlist-not-listed",
    action: "play-at-timestamp",
    async run(stage) {
      await configureKey(stage, await openSignedInPanel(stage), { startTime: "1:15" });
      await stage.step("Unfollow the playlist in Spotify, and open the panel again", async () => {
        stage.spotify.setPlaylists(
          playlists.map((playlist) => ({
            ...playlist,
            isFollowed: playlist.name !== offeringName,
          })),
        );
        const panel = await stage.openPanel();
        await waitForPlaylists(panel, [greetingName, "Closing Playlist", savedPlaylistOption]);
        const shown = await panel.selected("Playlist");
        assert.equal(shown, savedPlaylistOption, "The panel lost the playlist");
        return `the dropdown shows "${shown}" after the 2 playlists of the account`;
      });
      await pressToPlay(stage, { positionMs: 75_000 });
    },
  },
  {
    id: "playlist-no-sign-in",
    action: "play-at-timestamp",
    async run(stage) {
      const { deck, step } = stage;
      const firstPanel = await openSignedInPanel(stage);
      await configureKey(stage, firstPanel);
      const mark = deck.mark();
      await signOut(stage, firstPanel);
      const assertSavedPlaylist = async (panel: Panel): Promise<string> => {
        await waitUntil(
          `the panel shows ${playlistSignInText}`,
          async () => (await panel.playlistSignInLine()) === playlistSignInText,
        );
        await waitForPlaylists(panel, [savedPlaylistOption]);
        assert.equal(await panel.selected("Playlist"), savedPlaylistOption);
        assert.equal(countSince(deck, mark, "setSettings"), 0, "The panel changed the key");
        return `the dropdown shows only "${savedPlaylistOption}", and the panel shows "${playlistSignInText}"`;
      };
      await step("Look at the open panel", () => assertSavedPlaylist(firstPanel));
      await step("Close the panel and open it again", async () =>
        assertSavedPlaylist(await stage.openPanel()),
      );
    },
  },
  {
    id: "song-list",
    action: "play-at-timestamp",
    async run(stage) {
      const { deck, step } = stage;
      const panel = await openSignedInPanel(stage);
      await step(`Pick the device and ${offeringName}`, async () => {
        await panel.pick("Device", spotifyName);
        await pickPlaylist(panel, offeringName);
        await waitForTracks(panel, offeringSongNames);
        assert.equal(await panel.hasSelection("Track"), false, "The panel chose a song");
        assert.equal(countSince(deck, 0, "setSettings"), 0, "The panel saved a key with no song");
        return `the dropdown shows ${offeringSongNames.join(", ")}, with no song chosen`;
      });
      await step(`Pick ${trackName}, and type the start time 1:15`, async () => {
        await panel.pick("Track", trackName);
        await waitUntil("the host gets setSettings", () => countSince(deck, 0, "setSettings") > 0);
        const mark = deck.mark();
        await panel.typeStartTime("1:15");
        await waitUntil(
          "the host gets setSettings",
          () => countSince(deck, mark, "setSettings") > 0,
        );
        const saved = readSavedSong(stage, mark);
        assert.equal(saved.trackUri, trackUri, "The saved song differs");
        await panel.screenshot("key-settings");
        return `the host got setSettings with the trackUri ${saved.trackUri}`;
      });
      await pressToPlay(stage, { positionMs: 75_000 });
      await step("Pick Random song, and One song again", async () => {
        await panel.pick("Song", "Random song");
        await waitForSongs(panel, offeringSongNames);
        await panel.pick("Song", "One song");
        assert.equal(await panel.selected("Track"), trackName, "The panel lost the song");
        await delay(quietMs);
        const requests = songRequests(stage);
        assert.equal(requests.length, 1, "One pick of a playlist sends one request for its songs");
        return `the panel still shows ${trackName}, and the fake got only ${requests.join()}`;
      });
    },
  },
  {
    id: "song-list-change",
    action: "play-at-timestamp",
    async run(stage) {
      const { deck, step } = stage;
      const panel = await openSignedInPanel(stage);
      await configureKey(stage, panel);
      const mark = deck.mark();
      await step(`Pick ${greetingName}`, async () => {
        await pickPlaylist(panel, greetingName);
        await waitForTracks(panel, greetingSongNames);
        assert.equal(await panel.hasSelection("Track"), false, "The panel chose a song");
        assert.equal(countSince(deck, mark, "setSettings"), 0, "The panel saved the key");
        await panel.screenshot("no-song");
        return `the dropdown shows ${greetingSongNames.join(", ")}, and the host got no setSettings`;
      });
      await step("Pick Greeting Song 1", async () => {
        await panel.pick("Track", "Greeting Song 1");
        await waitUntil(
          "the host gets setSettings",
          () => countSince(deck, mark, "setSettings") > 0,
        );
        const saved = readSavedSong(stage, mark);
        assert.deepEqual(
          saved,
          { playlistUri: greetingPlaylistUri, trackUri: greetingTrackUri },
          "The saved song differs",
        );
        return `the host got setSettings with ${JSON.stringify(saved)}`;
      });
    },
  },
  {
    id: "song-not-listed",
    action: "play-at-timestamp",
    async run(stage) {
      const { deck, spotify, step } = stage;
      await configureKey(stage, await openSignedInPanel(stage), { startTime: "1:15" });
      spotify.setPlaylistTracks(
        "OfferingPlaylist000001",
        offeringSongs.filter(({ uri }) => uri !== trackUri),
      );
      const panel = await stage.openPanel();
      await step(`Remove ${trackName} in Spotify, and open the panel again`, async () => {
        await waitForTracks(panel, ["Offering Song 1", "Offering Song 3", savedSongOption]);
        const shown = await panel.selected("Track");
        assert.equal(shown, savedSongOption, "The panel lost the song");
        await panel.screenshot("saved-song");
        return `the dropdown shows "${shown}" after the 2 songs of the playlist`;
      });
      await step("Type the start time 9:59", async () => {
        const mark = deck.mark();
        await panel.typeStartTime("9:59");
        await waitUntil(
          "the host gets setSettings",
          () => countSince(deck, mark, "setSettings") > 0,
        );
        const saved = readSavedSong(stage, mark);
        assert.equal(saved.trackUri, trackUri, "The saved song differs");
        return `the host got setSettings with the trackUri ${saved.trackUri}`;
      });
    },
  },
  typeBadStartTime("song-late-start", "3:30", lateStartError),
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
          await panel.selected("Playlist"),
          await panel.selected("Track"),
          await panel.startTime(),
          await panel.selected("Playback device"),
        ];
        assert.deepEqual(
          shown,
          [spotifyName, offeringName, trackName, "1:15", playbackDevice],
          "The panel lost a choice",
        );
        return `the panel shows ${shown.join(", ")}`;
      };
      await step("Close the panel and open it again", async () => {
        const panel = await openPanel();
        await waitForPlaybackDevices(panel, reportedDevices);
        await waitForPlaylists(panel, playlistNames);
        await waitForTracks(panel, offeringSongNames);
        return await assertFields(panel, "Lobby Mac");
      });
      await step("Open the panel when Spotify does not report the device", async () => {
        const savedOption = "lobby-mac (not reported by Spotify)";
        spotify.setConditions({
          devices: [{ id: "booth-mac", name: "Booth Mac", isActive: true }],
        });
        const panel = await openPanel();
        await waitForPlaybackDevices(panel, ["Active device", "Booth Mac", savedOption]);
        await waitForPlaylists(panel, playlistNames);
        await waitForTracks(panel, offeringSongNames);
        return await assertFields(panel, savedOption);
      });
    },
  },
  {
    id: "random-song",
    action: "play-at-timestamp",
    async run(stage) {
      await configureRandomKey(stage, await openSignedInPanel(stage));
      await stage.step(`Press the key ${randomPressCount} times`, async () => {
        const played = await pressManyTimes(stage);
        const allowed = [
          `${offeringSongs[0]?.uri} at 0 ms`,
          `${trackUri} at 45000 ms`,
          `${offeringSongs[2]?.uri} at 0 ms`,
        ];
        assert.deepEqual(
          played.filter((song) => !allowed.includes(song)),
          [],
          "A song starts at a wrong time",
        );
        assert.ok(played.length > 1, "Each press plays the same song");
        assert.ok(played.includes(`${trackUri} at 45000 ms`), "No press plays song 2");
        return `the fake got ${randomPressCount} play requests: ${played.join(", ")}`;
      });
    },
  },
  {
    id: "random-song-late-start",
    action: "play-at-timestamp",
    async run(stage) {
      const { deck, step } = stage;
      const panel = await openSignedInPanel(stage);
      await configureRandomKey(stage, panel);
      await step("Type the start time 3:30 for Offering Song 2 of 3:00", async () => {
        const mark = deck.mark();
        await panel.typeSongStartTime("Offering Song 2", "3:30");
        await waitUntil(
          "the panel shows the error",
          async () => (await panel.songStartTimeErrors()).join() === lateStartError,
        );
        assert.equal(countSince(deck, mark, "setSettings"), 0, "The panel saved the start time");
        await panel.screenshot("error");
        return `the panel shows "${lateStartError}", and the host got no setSettings`;
      });
    },
  },
  {
    id: "random-song-added",
    action: "play-at-timestamp",
    async run(stage) {
      await configureRandomKey(stage, await openSignedInPanel(stage));
      stage.spotify.setPlaylistTracks("OfferingPlaylist000001", [...offeringSongs, addedSong]);
      await stage.step("Add Offering Song 4 to the playlist, and press the key", async () => {
        for (let press = 1; press <= maxPressesToAddedSong; press += 1) {
          const played = await pressForSong(stage);
          if (played.startsWith(addedSong.uri)) {
            assert.equal(played, `${addedSong.uri} at 0 ms`, "The added song starts late");
            return `press ${press} plays ${played}`;
          }
        }
        throw new Error(`No press of ${maxPressesToAddedSong} plays the added song`);
      });
    },
  },
  {
    id: "random-song-removed",
    action: "play-at-timestamp",
    async run(stage) {
      await configureRandomKey(stage, await openSignedInPanel(stage));
      stage.spotify.setPlaylistTracks(
        "OfferingPlaylist000001",
        offeringSongs.filter(({ uri }) => uri !== trackUri),
      );
      await stage.step(
        `Remove Offering Song 2 from the playlist, and press the key ${randomPressCount} times`,
        async () => {
          const played = await pressManyTimes(stage);
          assert.ok(!played.some((song) => song.startsWith(trackUri)), "A removed song plays");
          return `the fake got ${randomPressCount} play requests: ${played.join(", ")}`;
        },
      );
    },
  },
  {
    id: "random-song-reopen",
    action: "play-at-timestamp",
    async run(stage) {
      await configureRandomKey(stage, await openSignedInPanel(stage));
      await stage.step("Close the panel and open it again", async () => {
        const panel = await stage.openPanel();
        await waitForSongs(panel, offeringSongNames);
        await waitForPlaylists(panel, playlistNames);
        const shown = [
          await panel.selected("Song"),
          await panel.selected("Playlist"),
          ...(await Promise.all(offeringSongNames.map((name) => panel.songStartTime(name)))),
        ];
        assert.deepEqual(
          shown,
          ["Random song", offeringName, "", "0:45", ""],
          "The panel lost a choice",
        );
        assert.equal(await panel.showsSongPages(), false, "The panel shows pages for 3 songs");
        return `the panel shows ${JSON.stringify(shown)} and no page buttons`;
      });
    },
  },
  {
    id: "random-song-pages",
    action: "play-at-timestamp",
    async run(stage) {
      const { deck, spotify, step } = stage;
      const firstPage = longPlaylistNames.slice(0, 10);
      const lastPage = longPlaylistNames.slice(20);
      const savedStartTimes = { [trackUri]: 45_000, [longPlaylist[22]?.uri ?? ""]: 75_000 };
      spotify.setPlaylistTracks("OfferingPlaylist000001", longPlaylist);
      const panel = await openSignedInPanel(stage);
      await configureRandomKey(stage, panel, firstPage);
      await step("Look at the first page", async () => {
        const proof = await assertSongPage(panel, firstPage, "Songs 1 to 10 of 25");
        assert.equal(await panel.isSongPageDisabled("Previous"), true, "Previous is not disabled");
        assert.equal(await panel.isSongPageDisabled("Next"), false, "Next is disabled");
        return `${proof}, with Previous disabled`;
      });
      await step("Choose Next", async () => {
        await panel.chooseSongPage("Next");
        const names = longPlaylistNames.slice(10, 20);
        const proof = await assertSongPage(panel, names, "Songs 11 to 20 of 25");
        await panel.screenshot("page-2");
        return proof;
      });
      await step("Choose Next again", async () => {
        await panel.chooseSongPage("Next");
        const proof = await assertSongPage(panel, lastPage, "Songs 21 to 25 of 25");
        assert.equal(await panel.isSongPageDisabled("Previous"), false, "Previous is disabled");
        assert.equal(await panel.isSongPageDisabled("Next"), true, "Next is not disabled");
        return `${proof}, with Next disabled`;
      });
      await step("Type the start time 1:15 for Offering Song 23", async () => {
        const mark = deck.mark();
        await panel.typeSongStartTime("Offering Song 23", "1:15");
        await waitUntil(
          "the host gets setSettings",
          () => countSince(deck, mark, "setSettings") > 0,
        );
        const saved = readSavedStartTimes(stage, mark);
        assert.deepEqual(saved, savedStartTimes, "The saved start times differ");
        return `the host got setSettings with ${JSON.stringify(saved)}`;
      });
      await step("Type 1:75 for Offering Song 23, and save from the page before", async () => {
        const mark = deck.mark();
        await panel.typeSongStartTime("Offering Song 23", "1:75");
        await panel.chooseSongPage("Previous");
        await panel.typeSongStartTime("Offering Song 12", "0:30");
        const proof = await assertSongPage(panel, lastPage, "Songs 21 to 25 of 25");
        const errors = await panel.songStartTimeErrors();
        assert.deepEqual(errors, [startTimeError], "The error line differs");
        assert.equal(countSince(deck, mark, "setSettings"), 0, "The panel saved the start time");
        return `${proof} and "${errors.join()}", and the host got no setSettings`;
      });
      await step(`Pick ${greetingName}`, async () => {
        await pickPlaylist(panel, greetingName);
        await waitForSongs(panel, greetingSongNames);
        return `the panel lists ${greetingSongNames.join(", ")}`;
      });
      await step(`Pick ${offeringName} again`, async () => {
        await pickPlaylist(panel, offeringName);
        return await assertSongPage(panel, firstPage, "Songs 1 to 10 of 25");
      });
    },
  },
  {
    id: "multi-action",
    action: "play-at-timestamp",
    isInMultiAction: true,
    async run(stage) {
      await configureKey(stage, await openSignedInPanel(stage), { startTime: "1:15" });
      await pressToPlay(stage, { positionMs: 75_000 });
    },
  },
];
