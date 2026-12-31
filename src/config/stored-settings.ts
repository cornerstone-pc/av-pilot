import { z } from "zod";

const storedTokensSchema = z.object({
  accessToken: z.string(),
  refreshToken: z.string(),
  expiresAtMs: z.number(),
  authorizedAtMs: z.number(),
});

const groupNumber = z.int().min(1).max(6);

export const speakerGroupsSchema = z.object({ notInUse: groupNumber, inUse: groupNumber });

export type SpeakerGroups = z.infer<typeof speakerGroupsSchema>;

export const storedSettingsSchema = z
  .object({
    devices: z.array(z.json()).default([]),
    spotifyTokens: z.record(z.string(), storedTokensSchema).optional(),
    oneSpeaker: z.record(z.string(), speakerGroupsSchema).optional(),
  })
  .catchall(z.json());

export type StoredSettings = z.infer<typeof storedSettingsSchema>;

export type SettingsPort = {
  readSettings: () => Promise<unknown>;
  writeSettings: (settings: StoredSettings) => Promise<void>;
};

export type WithSettings = <Result>(
  task: (port: SettingsPort) => Promise<Result>,
) => Promise<Result>;
