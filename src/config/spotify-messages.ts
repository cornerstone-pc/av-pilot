import { z } from "zod";

export const spotifyRequestSchema = z.discriminatedUnion("event", [
  z.object({ event: z.literal("readSpotifyStatus") }),
  z.object({ event: z.literal("signInSpotify"), device: z.string() }),
  z.object({ event: z.literal("signOutSpotify"), device: z.string() }),
]);

const spotifyStatusSchema = z.object({
  name: z.string(),
  signIn: z.object({ startedAtMs: z.number(), endsAtMs: z.number() }).nullable(),
  error: z.string().nullable(),
});

export const spotifyStatusMessageSchema = z.object({
  event: z.literal("spotifyStatus"),
  devices: z.array(spotifyStatusSchema),
});

export const playbackDevicesRequestSchema = z.object({
  event: z.literal("readSpotifyPlaybackDevices"),
  device: z.string(),
});

const playbackDeviceSchema = z.object({ id: z.string(), name: z.string() });

export const playbackDevicesMessageSchema = z.object({
  event: z.literal("spotifyPlaybackDevices"),
  device: z.string(),
  playbackDevices: z.array(playbackDeviceSchema),
});

export type SpotifyRequest = z.infer<typeof spotifyRequestSchema>;
export type SpotifyStatus = z.infer<typeof spotifyStatusSchema>;
export type SpotifyStatusMessage = z.infer<typeof spotifyStatusMessageSchema>;
export type PlaybackDevicesRequest = z.infer<typeof playbackDevicesRequestSchema>;
export type PlaybackDevice = z.infer<typeof playbackDeviceSchema>;
export type PlaybackDevicesMessage = z.infer<typeof playbackDevicesMessageSchema>;
