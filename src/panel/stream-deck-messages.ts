import { z } from "zod";

export const globalSettingsMessageSchema = z.object({
  event: z.literal("didReceiveGlobalSettings"),
  payload: z.object({ settings: z.unknown() }),
});

export const pluginMessageSchema = z.object({
  event: z.literal("sendToPropertyInspector"),
  payload: z.unknown(),
});
