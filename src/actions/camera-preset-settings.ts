import { z } from "zod";
import { parseSettings, type SettingsResult } from "./parse-settings";

export const recallPresetActionId = "com.cornerstone-pc.av-pilot.recall-preset";
export const savePresetActionId = "com.cornerstone-pc.av-pilot.save-preset";

export const presetNumber = z.int().min(0).max(89);

const cameraPresetSettingsSchema = z.object({
  device: z.string().min(1),
  preset: presetNumber,
});

export type CameraPresetSettings = z.infer<typeof cameraPresetSettingsSchema>;

export function parseCameraPresetSettings(settings: unknown): SettingsResult<CameraPresetSettings> {
  return parseSettings(cameraPresetSettingsSchema, settings);
}
