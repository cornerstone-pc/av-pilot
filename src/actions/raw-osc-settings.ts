import { z } from "zod";
import { parseSettings, type SettingsResult } from "./parse-settings";

export const maxArgumentCount = 4;

export const rawOscAddress = z.string().regex(/^\/\S+$/);

export const rawOscArgument = z.discriminatedUnion("type", [
  z.object({ type: z.literal("i"), value: z.int32() }),
  z.object({ type: z.literal("f"), value: z.float32() }),
  z.object({ type: z.literal("s"), value: z.string() }),
]);

const rawOscSettingsSchema = z.object({
  device: z.string().min(1),
  address: rawOscAddress,
  args: z.array(rawOscArgument).max(maxArgumentCount),
});

export type RawOscArgument = z.infer<typeof rawOscArgument>;
export type RawOscSettings = z.infer<typeof rawOscSettingsSchema>;

export function parseRawOscSettings(settings: unknown): SettingsResult<RawOscSettings> {
  return parseSettings(rawOscSettingsSchema, settings);
}
