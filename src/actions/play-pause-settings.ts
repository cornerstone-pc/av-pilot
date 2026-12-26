import { z } from "zod";
import { parseSettings, type SettingsResult } from "./parse-settings";

const playPauseSettingsSchema = z.object({
  device: z.string().min(1),
  mode: z.enum(["play", "pause", "toggle"]),
});

export type PlayPauseSettings = z.infer<typeof playPauseSettingsSchema>;

export function parsePlayPauseSettings(settings: unknown): SettingsResult<PlayPauseSettings> {
  return parseSettings(playPauseSettingsSchema, settings);
}
