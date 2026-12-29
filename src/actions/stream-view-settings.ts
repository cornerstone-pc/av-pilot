import { z } from "zod";
import { presetNumber } from "./camera-preset-settings";
import { parseSettings, type SettingsResult } from "./parse-settings";

export const moveDurationSeconds = z.number().min(0).max(10);

const streamViewSettingsSchema = z
  .object({
    device: z.string().min(1),
    scene: z.string().min(1),
    camera: z.string().min(1).optional(),
    preset: presetNumber.optional(),
    moveScene: z.string().min(1).optional(),
    moveSeconds: moveDurationSeconds.default(2),
  })
  .refine(({ camera, preset }) => preset === undefined || camera !== undefined, {
    path: ["preset"],
    error: "A preset needs a camera",
  });

export type StreamViewSettings = z.infer<typeof streamViewSettingsSchema>;

export function parseStreamViewSettings(settings: unknown): SettingsResult<StreamViewSettings> {
  return parseSettings(streamViewSettingsSchema, settings);
}
