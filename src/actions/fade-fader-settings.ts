import { z } from "zod";
import { parseSettings, type SettingsResult } from "./parse-settings";
import { stripAddress } from "./x32-strips";

export const fadeLevelDb = z.number().min(-90).max(10);
export const fadeDurationSeconds = z.number().min(0).max(60);

const fadeFaderSettingsSchema = z.object({
  device: z.string().min(1),
  strip: stripAddress,
  levelDb: fadeLevelDb,
  durationSeconds: fadeDurationSeconds,
});

export type FadeFaderSettings = z.infer<typeof fadeFaderSettingsSchema>;

export function parseFadeFaderSettings(settings: unknown): SettingsResult<FadeFaderSettings> {
  return parseSettings(fadeFaderSettingsSchema, settings);
}
