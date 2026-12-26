import { z } from "zod";
import { muteMode } from "./mute-mode";
import { parseSettings, type SettingsResult } from "./parse-settings";

const muteGroupSettingsSchema = z.object({
  device: z.string().min(1),
  group: z.int().min(1).max(6),
  mode: muteMode,
});

export type MuteGroupSettings = z.infer<typeof muteGroupSettingsSchema>;

export function parseMuteGroupSettings(settings: unknown): SettingsResult<MuteGroupSettings> {
  return parseSettings(muteGroupSettingsSchema, settings);
}
