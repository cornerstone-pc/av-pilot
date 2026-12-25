import { describe, expect, it } from "bun:test";
import {
  globalSettingsMessageSchema,
  pluginMessageSchema,
} from "../../src/panel/stream-deck-messages";

const settingsMessage = { event: "didReceiveGlobalSettings", payload: { settings: {} } };
const pluginMessage = {
  action: "com.cornerstone-pc.av-pilot.mute-group",
  context: "key-1",
  event: "sendToPropertyInspector",
  payload: { event: "devicesSaved" },
};

describe("globalSettingsMessageSchema", () => {
  it.each([
    [settingsMessage, true],
    [{ ...settingsMessage, payload: null }, false],
    [pluginMessage, false],
  ])("reads %j: %p", (message, isRead) => {
    expect(globalSettingsMessageSchema.safeParse(message).success).toBe(isRead);
  });
});

describe("pluginMessageSchema", () => {
  it.each([
    [pluginMessage, true],
    [settingsMessage, false],
  ])("reads %j: %p", (message, isRead) => {
    expect(pluginMessageSchema.safeParse(message).success).toBe(isRead);
  });
});
