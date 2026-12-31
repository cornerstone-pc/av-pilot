import streamDeck from "@elgato/streamdeck";
import { createCameraClients } from "./actions/camera-clients";
import { RecallPresetAction, SavePresetAction } from "./actions/camera-preset";
import { FadeFaderAction } from "./actions/fade-fader";
import { MicStateAction } from "./actions/mic-state";
import { MuteChannelAction } from "./actions/mute-channel";
import { MuteGroupAction } from "./actions/mute-group";
import { OneSpeakerAction } from "./actions/one-speaker";
import { PlayAtTimestampAction } from "./actions/play-at-timestamp";
import { PlayPauseAction } from "./actions/play-pause";
import { RawOscAction } from "./actions/raw-osc";
import { RecorderAction } from "./actions/recorder";
import { StreamViewAction } from "./actions/stream-view";
import { createX32Clients } from "./actions/x32-clients";
import { testConnection } from "./config/connection-test";
import { testConnectionRequestSchema, type TestConnectionRequest } from "./config/device-messages";
import { parseDeviceProfiles, type DeviceProfile } from "./config/devices";
import { obsScenesRequestSchema, type ObsScenesRequest } from "./config/obs-messages";
import { readObsScenes } from "./config/obs-scenes";
import { createOneSpeaker } from "./config/one-speaker";
import { createQueue } from "./config/queue";
import { saveDevices } from "./config/save-devices";
import { createSpotifyClients } from "./config/spotify-clients";
import { readSpotifyHosts } from "./config/spotify-hosts";
import {
  playbackDevicesRequestSchema,
  playlistSongsRequestSchema,
  playlistsRequestSchema,
  spotifyRequestSchema,
  type PlaybackDevicesRequest,
  type PlaylistSongsRequest,
  type PlaylistsRequest,
} from "./config/spotify-messages";
import { readPlaybackDevices } from "./config/spotify-playback-devices";
import { readPlaylistSongs } from "./config/spotify-playlist-songs";
import { readPlaylists } from "./config/spotify-playlists";
import { createSpotifySignIn } from "./config/spotify-sign-in";
import { createSpotifyTokens } from "./config/spotify-tokens";
import type { SettingsPort, WithSettings } from "./config/stored-settings";
import { createObsClient } from "./devices/obs";
import { createPtzOpticsClient } from "./devices/ptzoptics";
import { createSpotifyClient } from "./devices/spotify";
import { createX32Client } from "./devices/x32";

const logger = streamDeck.logger.createScope("Devices");
const x32Clients = createX32Clients(createX32Client);
const muteGroupAction = new MuteGroupAction(x32Clients);
const muteChannelAction = new MuteChannelAction(x32Clients);
const fadeFaderAction = new FadeFaderAction(x32Clients);
const rawOscAction = new RawOscAction(x32Clients);
const recorderAction = new RecorderAction(x32Clients);
const cameraClients = createCameraClients(createPtzOpticsClient);
const recallPresetAction = new RecallPresetAction(cameraClients);
const savePresetAction = new SavePresetAction(cameraClients);
const streamViewAction = new StreamViewAction(cameraClients);

const settingsPort: SettingsPort = {
  readSettings: () => streamDeck.settings.getGlobalSettings(),
  writeSettings: (settings) => streamDeck.settings.setGlobalSettings(settings),
};
const enqueueSettingsTask = createQueue();
const withSettings: WithSettings = (task) => enqueueSettingsTask(() => task(settingsPort));

const oneSpeaker = createOneSpeaker(withSettings, x32Clients.nameOf);
const micStateAction = new MicStateAction(x32Clients, oneSpeaker);
const oneSpeakerAction = new OneSpeakerAction(x32Clients, oneSpeaker);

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
const playAtTimestampAction = new PlayAtTimestampAction(
  spotifyClients,
  () => void spotifySignIn.publishStatus().catch(logPanelFailure),
);
const playPauseAction = new PlayPauseAction(
  spotifyClients,
  () => void spotifySignIn.publishStatus().catch(logPanelFailure),
);

let deviceProfiles: DeviceProfile[] = [];

function logPanelFailure(error: unknown): void {
  spotifyLogger.error("Panel request failed", error);
}

function applyDeviceProfiles(globalSettings: unknown): void {
  const result = parseDeviceProfiles(globalSettings);
  if (result.ok) {
    logger.info("Device profiles loaded", { count: result.profiles.length });
    deviceProfiles = result.profiles;
    const mixers = result.profiles.filter((profile) => profile.kind === "x32");
    x32Clients.setProfiles(mixers);
    void muteGroupAction.readConsoles();
    void muteChannelAction.readConsoles();
    void recorderAction.readConsoles();
    void oneSpeakerAction.showKeys();
    cameraClients.setProfiles(result.profiles.filter((profile) => profile.kind === "ptzoptics"));
    streamViewAction.setProfiles(result.profiles.filter((profile) => profile.kind === "obs"));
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

async function sendConnectionTest(request: TestConnectionRequest): Promise<void> {
  await streamDeck.ui.sendToPropertyInspector(
    await testConnection(request, {
      profiles: deviceProfiles,
      x32Clients,
      openCamera: createPtzOpticsClient,
      openObs: createObsClient,
    }),
  );
}

async function sendObsScenes(request: ObsScenesRequest): Promise<void> {
  await streamDeck.ui.sendToPropertyInspector(
    await readObsScenes(request, {
      profiles: deviceProfiles,
      openObs: createObsClient,
      reportFailure: (error) => logger.error("OBS scenes not listed", error),
    }),
  );
}

async function sendPlaybackDevices(request: PlaybackDevicesRequest): Promise<void> {
  await streamDeck.ui.sendToPropertyInspector(
    await readPlaybackDevices(request, {
      clients: spotifyClients,
      reportFailure: (error) => spotifyLogger.error("Playback devices not listed", error),
    }),
  );
}

async function sendPlaylists(request: PlaylistsRequest): Promise<void> {
  await streamDeck.ui.sendToPropertyInspector(
    await readPlaylists(request, {
      clients: spotifyClients,
      reportFailure: (error) => spotifyLogger.error("Playlists not listed", error),
    }),
  );
}

async function sendPlaylistSongs(request: PlaylistSongsRequest): Promise<void> {
  await streamDeck.ui.sendToPropertyInspector(
    await readPlaylistSongs(request, {
      clients: spotifyClients,
      reportFailure: (error) => spotifyLogger.error("Playlist songs not listed", error),
    }),
  );
}

streamDeck.ui.onSendToPlugin(({ payload }) => {
  const request = spotifyRequestSchema.safeParse(payload);
  const devicesRequest = playbackDevicesRequestSchema.safeParse(payload);
  const playlistsRequest = playlistsRequestSchema.safeParse(payload);
  const songsRequest = playlistSongsRequestSchema.safeParse(payload);
  const scenesRequest = obsScenesRequestSchema.safeParse(payload);
  const connectionRequest = testConnectionRequestSchema.safeParse(payload);
  if (request.success) {
    void spotifySignIn.answer(request.data).catch(logPanelFailure);
  } else if (devicesRequest.success) {
    void sendPlaybackDevices(devicesRequest.data).catch(logPanelFailure);
  } else if (playlistsRequest.success) {
    void sendPlaylists(playlistsRequest.data).catch(logPanelFailure);
  } else if (songsRequest.success) {
    void sendPlaylistSongs(songsRequest.data).catch(logPanelFailure);
  } else if (scenesRequest.success) {
    void sendObsScenes(scenesRequest.data).catch((error: unknown) =>
      logger.error("Panel request failed", error),
    );
  } else if (connectionRequest.success) {
    void sendConnectionTest(connectionRequest.data).catch((error: unknown) =>
      logger.error("Connection test failed", error),
    );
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
streamDeck.actions.registerAction(recorderAction);
streamDeck.actions.registerAction(playAtTimestampAction);
streamDeck.actions.registerAction(playPauseAction);
streamDeck.actions.registerAction(recallPresetAction);
streamDeck.actions.registerAction(savePresetAction);
streamDeck.actions.registerAction(streamViewAction);
streamDeck.actions.registerAction(micStateAction);
streamDeck.actions.registerAction(oneSpeakerAction);

await streamDeck.connect();
applyDeviceProfiles(await withSettings(({ readSettings }) => readSettings()));
