import { z } from "zod";
import { parseSettings, type SettingsResult } from "./parse-settings";

export const playlistUri = z.string().regex(/^spotify:playlist:[A-Za-z0-9]{22}$/);
export const trackUri = z.string().regex(/^spotify:track:[A-Za-z0-9]{22}$/);
const startPosition = z.int().nonnegative();

const playlistSettingsSchema = z.object({
  device: z.string().min(1),
  playlistUri,
  playbackDeviceId: z.string().min(1).optional(),
});

const playAtTimestampSettingsSchema = z.discriminatedUnion("songChoice", [
  playlistSettingsSchema.extend({
    songChoice: z.literal("one-song").optional(),
    trackUri,
    positionMs: startPosition,
  }),
  playlistSettingsSchema.extend({
    songChoice: z.literal("random-song"),
    startTimesMs: z.record(trackUri, startPosition),
  }),
]);

export type PlayAtTimestampSettings = z.infer<typeof playAtTimestampSettingsSchema>;

export function parsePlayAtTimestampSettings(
  settings: unknown,
): SettingsResult<PlayAtTimestampSettings> {
  return parseSettings(playAtTimestampSettingsSchema, settings);
}
