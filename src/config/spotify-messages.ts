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

export type SpotifyRequest = z.infer<typeof spotifyRequestSchema>;
export type SpotifyStatus = z.infer<typeof spotifyStatusSchema>;
export type SpotifyStatusMessage = z.infer<typeof spotifyStatusMessageSchema>;
