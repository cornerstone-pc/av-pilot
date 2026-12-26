import streamDeck from "@elgato/streamdeck";
import { RecallPresetAction, SavePresetAction } from "./actions/camera-preset";
import { FadeFaderAction } from "./actions/fade-fader";
import { MuteChannelAction } from "./actions/mute-channel";
import { MuteGroupAction } from "./actions/mute-group";
import { RawOscAction } from "./actions/raw-osc";
import { parseDeviceProfiles } from "./config/devices";
import { saveDevices, type SaveDevicesPort } from "./config/save-devices";

const logger = streamDeck.logger.createScope("Devices");
const muteGroupAction = new MuteGroupAction();
const muteChannelAction = new MuteChannelAction();
const fadeFaderAction = new FadeFaderAction();
const rawOscAction = new RawOscAction();
const recallPresetAction = new RecallPresetAction();
const savePresetAction = new SavePresetAction();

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
  } else {
    logger.error("Device profiles rejected", result.error);
  }
}

const saveDevicesPort: SaveDevicesPort = {
  readSettings: () => streamDeck.settings.getGlobalSettings(),
  async writeSettings(settings) {
    await streamDeck.settings.setGlobalSettings(settings);
    applyDeviceProfiles(settings);
  },
  answer: (reply) => streamDeck.ui.sendToPropertyInspector(reply),
};

streamDeck.ui.onSendToPlugin(
  ({ payload }) =>
    void saveDevices(payload, saveDevicesPort).catch((error: unknown) =>
      logger.error("Device profiles not saved", error),
    ),
);
streamDeck.settings.onDidReceiveGlobalSettings(({ settings }) => applyDeviceProfiles(settings));
streamDeck.actions.registerAction(muteGroupAction);
streamDeck.actions.registerAction(muteChannelAction);
streamDeck.actions.registerAction(fadeFaderAction);
streamDeck.actions.registerAction(rawOscAction);
streamDeck.actions.registerAction(recallPresetAction);
streamDeck.actions.registerAction(savePresetAction);

await streamDeck.connect();
applyDeviceProfiles(await streamDeck.settings.getGlobalSettings());
