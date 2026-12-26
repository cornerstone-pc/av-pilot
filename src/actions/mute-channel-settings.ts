import { z } from "zod";
import { muteMode } from "./mute-mode";
import { parseSettings, type SettingsResult } from "./parse-settings";
import { stripAddress } from "./x32-strips";

const muteChannelSettingsSchema = z.object({
  device: z.string().min(1),
  strip: stripAddress,
  mode: muteMode,
});

export type MuteChannelSettings = z.infer<typeof muteChannelSettingsSchema>;

export function parseMuteChannelSettings(settings: unknown): SettingsResult<MuteChannelSettings> {
  return parseSettings(muteChannelSettingsSchema, settings);
}
