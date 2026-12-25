import streamDeck from "@elgato/streamdeck";
import { MuteGroupAction } from "./actions/mute-group";
import { parseDeviceProfiles } from "./config/devices";

const logger = streamDeck.logger.createScope("Devices");
const muteGroupAction = new MuteGroupAction();

function applyDeviceProfiles(globalSettings: unknown): void {
  const result = parseDeviceProfiles(globalSettings);
  if (result.ok) {
    logger.info("Device profiles loaded", { count: result.profiles.length });
    void muteGroupAction.setProfiles(result.profiles.filter((profile) => profile.kind === "x32"));
  } else {
    logger.error("Device profiles rejected", result.error);
  }
}

streamDeck.settings.onDidReceiveGlobalSettings(({ settings }) => applyDeviceProfiles(settings));
streamDeck.actions.registerAction(muteGroupAction);

await streamDeck.connect();
applyDeviceProfiles(await streamDeck.settings.getGlobalSettings());
