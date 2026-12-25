import { z } from "zod";

const muteGroupSettingsSchema = z.object({
  device: z.string().min(1),
  group: z.int().min(1).max(6),
  mode: z.enum(["mute", "unmute", "toggle"]),
});

export type MuteGroupSettings = z.infer<typeof muteGroupSettingsSchema>;

export type MuteGroupSettingsResult =
  | { ok: true; settings: MuteGroupSettings }
  | { ok: false; error: { kind: "invalid-settings"; message: string } };

export function parseMuteGroupSettings(settings: unknown): MuteGroupSettingsResult {
  const result = muteGroupSettingsSchema.safeParse(settings);
  if (result.success) {
    return { ok: true, settings: result.data };
  }
  return {
    ok: false,
    error: { kind: "invalid-settings", message: z.prettifyError(result.error) },
  };
}
