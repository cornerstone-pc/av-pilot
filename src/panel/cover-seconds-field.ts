import { coverDurationSeconds } from "../actions/stream-view-settings";

export function parseCoverSeconds(text: string): number | undefined {
  return text.trim() === "" ? undefined : coverDurationSeconds.safeParse(Number(text)).data;
}
