import type { z } from "zod";
import { fadeDurationSeconds, fadeLevelDb } from "../actions/fade-fader-settings";

function parseNumber(text: string, schema: z.ZodNumber): number | undefined {
  return text.trim() === "" ? undefined : schema.safeParse(Number(text)).data;
}

export function parseLevelDb(text: string): number | undefined {
  return parseNumber(text, fadeLevelDb);
}

export function parseDurationSeconds(text: string): number | undefined {
  return parseNumber(text, fadeDurationSeconds);
}
