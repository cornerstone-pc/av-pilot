import { z } from "zod";
import { deviceName } from "../profile-fields";

export { startBrowserSignIn, type BrowserSignInError } from "./browser-sign-in";
export { createSpotifyClient } from "./client";
export type { SpotifyTokens, SpotifyTokenStore } from "./sign-in";

export const spotifyProfileSchema = z.object({
  kind: z.literal("spotify"),
  name: deviceName,
  clientId: z.string().trim().min(1),
});
