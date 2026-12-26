import { z } from "zod";
import { parseSettings, type SettingsResult } from "./parse-settings";

export const playlistUri = z.string().regex(/^spotify:playlist:[A-Za-z0-9]{22}$/);
export const trackUri = z.string().regex(/^spotify:track:[A-Za-z0-9]{22}$/);

const playAtTimestampSettingsSchema = z.object({
  device: z.string().min(1),
  playlistUri,
  trackUri,
  positionMs: z.int().nonnegative(),
  playbackDeviceId: z.string().min(1).optional(),
});

export type PlayAtTimestampSettings = z.infer<typeof playAtTimestampSettingsSchema>;

export function parsePlayAtTimestampSettings(
  settings: unknown,
): SettingsResult<PlayAtTimestampSettings> {
  return parseSettings(playAtTimestampSettingsSchema, settings);
}
