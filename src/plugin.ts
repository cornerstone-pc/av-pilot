import streamDeck from "@elgato/streamdeck";
import { parseDeviceProfiles } from "./config/devices";

const logger = streamDeck.logger.createScope("Devices");

function logDeviceProfiles(globalSettings: unknown): void {
  const result = parseDeviceProfiles(globalSettings);
  if (result.ok) {
    logger.info("Device profiles loaded", { count: result.profiles.length });
  } else {
    logger.error("Device profiles rejected", result.error);
  }
}

streamDeck.settings.onDidReceiveGlobalSettings(({ settings }) => logDeviceProfiles(settings));

await streamDeck.connect();
logDeviceProfiles(await streamDeck.settings.getGlobalSettings());
