import streamDeck from "@elgato/streamdeck";
import { RecallPresetAction, SavePresetAction } from "./actions/camera-preset";
import { FadeFaderAction } from "./actions/fade-fader";
import { MuteChannelAction } from "./actions/mute-channel";
import { MuteGroupAction } from "./actions/mute-group";
import { RawOscAction } from "./actions/raw-osc";
import { parseDeviceProfiles } from "./config/devices";
import { createQueue } from "./config/queue";
import { saveDevices } from "./config/save-devices";
import { createSpotifyClients } from "./config/spotify-clients";
import { readSpotifyHosts } from "./config/spotify-hosts";
import { spotifyRequestSchema } from "./config/spotify-messages";
import { createSpotifySignIn } from "./config/spotify-sign-in";
import { createSpotifyTokens } from "./config/spotify-tokens";
import type { SettingsPort, WithSettings } from "./config/stored-settings";
import { createSpotifyClient } from "./devices/spotify";

const logger = streamDeck.logger.createScope("Devices");
const muteGroupAction = new MuteGroupAction();
const muteChannelAction = new MuteChannelAction();
const fadeFaderAction = new FadeFaderAction();
const rawOscAction = new RawOscAction();
const recallPresetAction = new RecallPresetAction();
const savePresetAction = new SavePresetAction();

const settingsPort: SettingsPort = {
  readSettings: () => streamDeck.settings.getGlobalSettings(),
  writeSettings: (settings) => streamDeck.settings.setGlobalSettings(settings),
};
const enqueueSettingsTask = createQueue();
const withSettings: WithSettings = (task) => enqueueSettingsTask(() => task(settingsPort));

const spotifyLogger = streamDeck.logger.createScope("Spotify");
const spotifyHosts = readSpotifyHosts(process.env, (variable) =>
  spotifyLogger.error("Spotify host ignored. It must be http://127.0.0.1", { variable }),
);
const spotifyTokens = createSpotifyTokens(withSettings);
const spotifyClients = createSpotifyClients((profile) =>
  createSpotifyClient({
    clientId: profile.clientId,
    tokenStore: spotifyTokens.storeOf(profile),
    ...spotifyHosts,
  }),
);
const spotifySignIn = createSpotifySignIn({
  clients: spotifyClients,
  listSignIns: spotifyTokens.list,
  openUrl: (url) => streamDeck.system.openUrl(url),
  sendStatus: (status) => streamDeck.ui.sendToPropertyInspector(status),
  reportFailure: (error) => spotifyLogger.error("Spotify sign-in failed", error),
});

function applyDeviceProfiles(globalSettings: unknown): void {
  const result = parseDeviceProfiles(globalSettings);
  if (result.ok) {
    logger.info("Device profiles loaded", { count: result.profiles.length });
    const mixers = result.profiles.filter((profile) => profile.kind === "x32");
    void muteGroupAction.setProfiles(mixers);
    void muteChannelAction.setProfiles(mixers);
    fadeFaderAction.setProfiles(mixers);
    rawOscAction.setProfiles(mixers);
    const cameras = result.profiles.filter((profile) => profile.kind === "ptzoptics");
    recallPresetAction.setProfiles(cameras);
    savePresetAction.setProfiles(cameras);
    spotifySignIn.setProfiles(result.profiles.filter((profile) => profile.kind === "spotify"));
  } else {
    logger.error("Device profiles rejected", result.error);
  }
}

async function savePanelDevices(payload: unknown): Promise<void> {
  await withSettings(({ readSettings, writeSettings }) =>
    saveDevices(payload, {
      readSettings,
      async writeSettings(settings) {
        await writeSettings(settings);
        applyDeviceProfiles(settings);
      },
      answer: (reply) => streamDeck.ui.sendToPropertyInspector(reply),
    }),
  );
  await spotifySignIn.publishStatus();
}

streamDeck.ui.onSendToPlugin(({ payload }) => {
  const request = spotifyRequestSchema.safeParse(payload);
  if (request.success) {
    void spotifySignIn
      .answer(request.data)
      .catch((error: unknown) => spotifyLogger.error("Panel request failed", error));
  } else {
    void savePanelDevices(payload).catch((error: unknown) =>
      logger.error("Device profiles not saved", error),
    );
  }
});
streamDeck.settings.onDidReceiveGlobalSettings(({ settings }) => applyDeviceProfiles(settings));
streamDeck.actions.registerAction(muteGroupAction);
streamDeck.actions.registerAction(muteChannelAction);
streamDeck.actions.registerAction(fadeFaderAction);
streamDeck.actions.registerAction(rawOscAction);
streamDeck.actions.registerAction(recallPresetAction);
streamDeck.actions.registerAction(savePresetAction);

await streamDeck.connect();
applyDeviceProfiles(await withSettings(({ readSettings }) => readSettings()));
