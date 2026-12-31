import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { z } from "zod";
import type { SpotifyFake } from "../device-fakes";
import type { Panel } from "../panel";
import type { Journey, Stage } from "../stage";
import type { StreamDeckHost } from "../stream-deck-host";
import { waitUntil } from "../wait";
import { addX32, countSince, x32Name } from "./volunteer";

export const spotifyName = "Church Spotify";
const clientId = "church-client-id";
const callbackUrl = "http://127.0.0.1:43821/callback";
const dayMs = 24 * 60 * 60 * 1000;
const settleMs = 500;
const spotifyProfile = { kind: "spotify", name: spotifyName, clientId };

const signedInSettingsSchema = z.object({
  spotifyTokens: z.object({
    [spotifyName]: z.object({
      accessToken: z.string().min(1),
      refreshToken: z.string().min(1),
      authorizedAtMs: z.number(),
    }),
  }),
});

function storedTokens(deck: StreamDeckHost) {
  const settings = signedInSettingsSchema.safeParse(deck.globalSettings());
  return settings.data?.spotifyTokens[spotifyName];
}

export async function waitForStatus(panel: Panel, text: string): Promise<string> {
  await waitUntil(`the panel shows ${text}`, async () =>
    (await panel.signInStatus()).includes(text),
  );
  return (await panel.signInStatus()).replaceAll("\n", " ");
}

async function assertNoListener(): Promise<void> {
  await assert.rejects(fetch(callbackUrl), "The plugin listens for a callback with no sign-in");
}

export async function addSpotify(panel: Panel): Promise<string> {
  await panel.fillDevice({ type: "Spotify", name: spotifyName, clientId });
  await panel.screenshot("spotify-form");
  await panel.save();
  return `the list shows ${spotifyName}: ${await waitForStatus(panel, "Not signed in")}`;
}

async function chooseSignIn(
  deck: StreamDeckHost,
  spotify: SpotifyFake,
  panel: Panel,
): Promise<string> {
  const mark = deck.mark();
  const openedUrls = () =>
    deck
      .receivedSince(mark)
      .flatMap((message) => (message.event === "openUrl" ? [message.payload.url] : []));
  await panel.signIn(spotifyName);
  await waitUntil("the plugin opens the browser", () => openedUrls().length > 0);
  const [authorizeUrl = ""] = openedUrls();
  assert.ok(authorizeUrl.startsWith(`${spotify.url}/authorize?`), "The browser opens another host");
  return authorizeUrl;
}

export async function signIn({ deck, spotify }: Stage, panel: Panel): Promise<string> {
  const page = await fetch(await chooseSignIn(deck, spotify, panel));
  assert.equal(page.status, 200);
  assert.match(await page.text(), /Signed in\. Close this window\./);
  const status = await waitForStatus(panel, "Signed in");
  assert.notEqual(storedTokens(deck), undefined, "The settings hold no tokens");
  return `the settings hold the tokens, and the panel shows "${status}"`;
}

export const spotifySignInJourneys: Journey[] = [
  {
    id: "sign-in",
    action: "mute-group",
    async run(stage) {
      const { deck, step, openPanel } = stage;
      const panel = await openPanel();
      await step("Add a Spotify device", async () => {
        const proof = await addSpotify(panel);
        assert.deepEqual(deck.globalSettings(), { devices: [spotifyProfile] });
        await assertNoListener();
        return `${proof}, and no listener runs`;
      });
      await step("Choose Sign in and approve in the browser", async () => {
        const proof = await signIn(stage, panel);
        const signedInAtMs = storedTokens(deck)?.authorizedAtMs ?? 0;
        const [startDate, endDate] = [signedInAtMs, signedInAtMs + 180 * dayMs].map((dateMs) =>
          new Date(dateMs).toLocaleDateString("en-US"),
        );
        assert.equal(
          await panel.signInStatus(),
          `Signed in on ${startDate}. The sign-in ends on ${endDate}.`,
        );
        await assertNoListener();
        return `${proof}, and the listener stopped`;
      });
    },
  },
  {
    id: "wrong-state",
    action: "mute-group",
    async run({ deck, spotify, step, openPanel }) {
      const panel = await openPanel();
      await step("Add a Spotify device", () => addSpotify(panel));
      await step("Choose Sign in and answer with a wrong state", async () => {
        await chooseSignIn(deck, spotify, panel);
        const page = await fetch(`${callbackUrl}?code=code&state=wrong`);
        assert.equal(page.status, 400);
        const status = await waitForStatus(panel, "does not belong to this sign-in");
        assert.deepEqual(deck.globalSettings(), { devices: [spotifyProfile] });
        assert.deepEqual(spotify.requests(), [], "Spotify got a request");
        await panel.screenshot("wrong-state");
        return `the panel shows "${status}", the settings hold no tokens, and Spotify got no request`;
      });
    },
  },
  {
    id: "device-save",
    action: "mute-group",
    async run(stage) {
      const { deck, step, startX32, openPanel } = stage;
      const x32 = await startX32();
      const panel = await openPanel();
      await step("Add a Spotify device", () => addSpotify(panel));
      await step("Sign in", () => signIn(stage, panel));
      await step("Add an X32", async () => {
        const tokens = storedTokens(deck);
        const proof = await addX32(panel, x32Name, x32.port);
        assert.deepEqual(storedTokens(deck), tokens, "The tokens changed");
        return `${proof}, and the settings hold the same tokens: ${await waitForStatus(panel, "Signed in")}`;
      });
    },
  },
  {
    id: "sign-out",
    action: "mute-group",
    async run(stage) {
      const { deck, step, openPanel } = stage;
      const panel = await openPanel();
      await step("Add a Spotify device", () => addSpotify(panel));
      await step("Sign in", () => signIn(stage, panel));
      await step("Choose Sign out", async () => {
        await panel.signOut(spotifyName);
        const status = await waitForStatus(panel, "Not signed in");
        assert.deepEqual(deck.globalSettings(), { devices: [spotifyProfile], spotifyTokens: {} });
        return `the panel shows "${status}", and the settings hold no tokens`;
      });
    },
  },
  {
    id: "restart",
    action: "mute-group",
    async run(stage) {
      const { step, openPanel, restartPlugin } = stage;
      const panel = await openPanel();
      await step("Add a Spotify device", () => addSpotify(panel));
      await step("Sign in", () => signIn(stage, panel));
      await step("Start the plugin again and open the panel", async () => {
        const proof = await restartPlugin();
        const status = await waitForStatus(await openPanel(), "Signed in");
        return `${proof}, and the panel shows "${status}"`;
      });
    },
  },
  {
    id: "ends-soon",
    action: "mute-group",
    async run(stage) {
      const { deck, step, openPanel } = stage;
      const panel = await openPanel();
      await step("Add a Spotify device", () => addSpotify(panel));
      await step("Sign in", () => signIn(stage, panel));
      const openAfterDays = async (days: number): Promise<Panel> =>
        await openPanel((storedTokens(deck)?.authorizedAtMs ?? 0) + days * dayMs);
      await step("Open the panel with 15 days left", async () => {
        const status = await waitForStatus(await openAfterDays(165), "Signed in");
        assert.doesNotMatch(status, /ends soon/);
        return `the panel shows "${status}" and no warning`;
      });
      await step("Open the panel with 14 days left", async () => {
        const status = await waitForStatus(await openAfterDays(166), "The sign-in ends soon");
        return `the panel shows "${status}"`;
      });
    },
  },
  {
    id: "unknown-request",
    action: "play-at-timestamp",
    async run(stage) {
      const { deck, spotify, step, openPanel, readPluginLog } = stage;
      const panel = await openPanel();
      await step("Add a Spotify device", () => addSpotify(panel));
      await step("Sign in", () => signIn(stage, panel));
      await step("Pick the device", async () => {
        await panel.pick("Device", spotifyName);
        await waitUntil("the panel offers the playback devices", async () =>
          (await panel.playbackDeviceOptions()).includes("Booth Mac"),
        );
        await delay(settleMs);
        return "the panel offers the playback devices of Spotify";
      });
      await step("Send a request that the plugin does not know", async () => {
        const mark = deck.mark();
        const settings = deck.globalSettings();
        const firstRequest = spotify.requests().length;
        const countReplies = () => countSince(deck, mark, "sendToPropertyInspector");
        const findWarnings = async (): Promise<string[]> =>
          (await readPluginLog()).split("\n").filter((line) => line.includes("readSomethingNew"));
        deck.sendFromPanel({ event: "readSomethingNew", device: "x" });
        await waitUntil(
          "the plugin handles the request",
          async () => countReplies() > 0 || (await findWarnings()).length > 0,
        );
        await delay(settleMs);
        assert.equal(countReplies(), 0, "The panel got a reply");
        assert.deepEqual(spotify.requests().slice(firstRequest), [], "Spotify got a request");
        assert.equal(countSince(deck, mark, "setGlobalSettings"), 0, "The plugin saved settings");
        assert.deepEqual(deck.globalSettings(), settings, "The settings changed");
        const warnings = await findWarnings();
        assert.equal(warnings.length, 1, "The log does not have one line for the request");
        assert.match(warnings[0] ?? "", /WARN/);
        return `the panel got no reply, Spotify got no request, and the log shows ${warnings[0]?.trim()}`;
      });
    },
  },
];
