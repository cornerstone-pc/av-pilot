import { z } from "zod";

export type InvalidSettings = { kind: "invalid-settings"; message: string };

export type SettingsResult<Settings> =
  { ok: true; settings: Settings } | { ok: false; error: InvalidSettings };

export function parseSettings<Settings>(
  schema: z.ZodType<Settings>,
  settings: unknown,
): SettingsResult<Settings> {
  const result = schema.safeParse(settings);
  if (result.success) {
    return { ok: true, settings: result.data };
  }
  return {
    ok: false,
    error: { kind: "invalid-settings", message: z.prettifyError(result.error) },
  };
}
