import { z } from "zod";
import { speakerGroupsSchema } from "../config/stored-settings";
import { parseSettings, type SettingsResult } from "./parse-settings";

const oneSpeakerSettingsSchema = z.object({
  device: z.string().min(1),
  groups: speakerGroupsSchema,
});

export type OneSpeakerSettings = z.infer<typeof oneSpeakerSettingsSchema>;

export function parseOneSpeakerSettings(settings: unknown): SettingsResult<OneSpeakerSettings> {
  return parseSettings(oneSpeakerSettingsSchema, settings);
}
