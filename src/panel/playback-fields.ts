import { trackUri } from "../actions/play-at-timestamp-settings";

export const startTimeError = "Type a start time such as 1:15, or leave it empty.";

type StartTimeReading = { ok: true; positionMs: number } | { ok: false; message: string };

export function parseTrackLink(text: string): string | undefined {
  const uri = text
    .trim()
    .replace(
      /^https:\/\/open\.spotify\.com\/(?:intl-[a-z]{2}\/)?track\/(\w+)(?:\?\S*)?$/,
      "spotify:track:$1",
    );
  return trackUri.safeParse(uri).data;
}

export function linkOf(uri: string): string {
  return uri.replace("spotify:track:", "https://open.spotify.com/track/");
}

export function parseStartTime(text: string): number | undefined {
  const time = text.trim();
  if (time === "") {
    return 0;
  }
  const [, minutes, seconds] = /^(\d{1,2}):([0-5]\d)$/.exec(time) ?? [];
  return minutes === undefined || seconds === undefined
    ? undefined
    : (Number(minutes) * 60 + Number(seconds)) * 1000;
}

export function parseSongStartTime(text: string, durationMs: number): StartTimeReading {
  const positionMs = parseStartTime(text);
  if (positionMs === undefined) {
    return { ok: false, message: startTimeError };
  }
  return positionMs === 0 || positionMs < durationMs
    ? { ok: true, positionMs }
    : {
        ok: false,
        message: `Type a start time before the end of the song at ${formatStartTime(durationMs)}.`,
      };
}

export function formatStartTime(positionMs: number): string {
  if (positionMs === 0) {
    return "";
  }
  const totalSeconds = Math.floor(positionMs / 1000);
  const seconds = String(totalSeconds % 60).padStart(2, "0");
  return `${Math.floor(totalSeconds / 60)}:${seconds}`;
}
