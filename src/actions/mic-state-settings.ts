import { z } from "zod";
import { parseSettings, type SettingsResult } from "./parse-settings";

export const muteGroupCount = 6;

const groupChoice = z.enum(["keep", "mute", "unmute"]);

type GroupChoice = z.infer<typeof groupChoice>;

const micStateSettingsSchema = z.object({
  device: z.string().min(1),
  groups: z
    .array(groupChoice)
    .length(muteGroupCount)
    .default(() => Array<GroupChoice>(muteGroupCount).fill("keep")),
});

export type MicStateSettings = z.infer<typeof micStateSettingsSchema>;

export function parseMicStateSettings(settings: unknown): SettingsResult<MicStateSettings> {
  return parseSettings(micStateSettingsSchema, settings);
}
