import { z } from "zod";
import { deviceName } from "../profile-fields";

export const spotifyProfileSchema = z.object({
  kind: z.literal("spotify"),
  name: deviceName,
  clientId: z.string().trim().min(1),
});
