import { z } from "zod";

export const panelDeviceSchema = z.looseObject({
  kind: z.enum(["x32", "ptzoptics", "spotify", "obs"]),
});

export const saveDevicesMessageSchema = z.object({
  event: z.literal("saveDevices"),
  devices: z.array(panelDeviceSchema),
});

export const saveDevicesReplySchema = z.discriminatedUnion("event", [
  z.object({ event: z.literal("devicesSaved") }),
  z.object({ event: z.literal("devicesRejected"), message: z.string().min(1) }),
]);

export const testConnectionRequestSchema = z.object({
  event: z.literal("testConnection"),
  device: z.string(),
});

export const connectionTestedMessageSchema = z.object({
  event: z.literal("connectionTested"),
  device: z.string(),
  ok: z.boolean(),
  message: z.string().min(1),
});

export type SaveDevicesMessage = z.infer<typeof saveDevicesMessageSchema>;
export type SaveDevicesReply = z.infer<typeof saveDevicesReplySchema>;
export type TestConnectionRequest = z.infer<typeof testConnectionRequestSchema>;
export type ConnectionTestedMessage = z.infer<typeof connectionTestedMessageSchema>;
