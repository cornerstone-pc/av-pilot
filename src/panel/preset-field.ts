import { presetNumber } from "../actions/camera-preset-settings";

export function parsePreset(text: string): number | undefined {
  return text.trim() === "" ? undefined : presetNumber.safeParse(Number(text)).data;
}
