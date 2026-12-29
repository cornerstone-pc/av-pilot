import { moveDurationSeconds } from "../actions/stream-view-settings";

export function parseMoveSeconds(text: string): number | undefined {
  return text.trim() === "" ? undefined : moveDurationSeconds.safeParse(Number(text)).data;
}
