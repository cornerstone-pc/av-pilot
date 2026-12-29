import { z } from "zod";

export const obsScenesRequestSchema = z.object({
  event: z.literal("readObsScenes"),
  device: z.string(),
});

const scenesMessageFields = { event: z.literal("obsScenes"), device: z.string() };

export const obsScenesMessageSchema = z.discriminatedUnion("ok", [
  z.object({ ...scenesMessageFields, ok: z.literal(true), scenes: z.array(z.string()) }),
  z.object({ ...scenesMessageFields, ok: z.literal(false), message: z.string().min(1) }),
]);

export type ObsScenesRequest = z.infer<typeof obsScenesRequestSchema>;
export type ObsScenesMessage = z.infer<typeof obsScenesMessageSchema>;
