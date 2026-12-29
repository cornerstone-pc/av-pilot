import { z } from "zod";
import { parseSettings, type SettingsResult } from "./parse-settings";

const recorderSettingsSchema = z.object({
  device: z.string().min(1),
  mode: z.enum(["record", "stop", "toggle"]),
});

export type RecorderSettings = z.infer<typeof recorderSettingsSchema>;

export function parseRecorderSettings(settings: unknown): SettingsResult<RecorderSettings> {
  return parseSettings(recorderSettingsSchema, settings);
}
