import { z } from "zod";

export const muteMode = z.enum(["mute", "unmute", "toggle"]);

export type MuteMode = z.infer<typeof muteMode>;
