import { z } from "zod";
import { parseSettings, type SettingsResult } from "./parse-settings";

const muteGroupSettingsSchema = z.object({
  device: z.string().min(1),
  group: z.int().min(1).max(6),
  mode: z.enum(["mute", "unmute", "toggle"]),
});

export type MuteGroupSettings = z.infer<typeof muteGroupSettingsSchema>;

export type MuteGroupSettingsResult = SettingsResult<MuteGroupSettings>;

export function parseMuteGroupSettings(settings: unknown): MuteGroupSettingsResult {
  return parseSettings(muteGroupSettingsSchema, settings);
}
