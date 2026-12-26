import { playlistUri, trackUri } from "../actions/play-at-timestamp-settings";

type LinkKind = "playlist" | "track";

const uriSchemas = { playlist: playlistUri, track: trackUri };

export function parseSpotifyLink(kind: LinkKind, text: string): string | undefined {
  const uri = text
    .trim()
    .replace(
      /^https:\/\/open\.spotify\.com\/(?:intl-[a-z]{2}\/)?(\w+)\/(\w+)(?:\?\S*)?$/,
      "spotify:$1:$2",
    );
  return uriSchemas[kind].safeParse(uri).data;
}

export function linkOf(uri: string): string {
  const [, kind, id] = uri.split(":");
  return `https://open.spotify.com/${kind}/${id}`;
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

export function formatStartTime(positionMs: number): string {
  if (positionMs === 0) {
    return "";
  }
  const totalSeconds = Math.floor(positionMs / 1000);
  const seconds = String(totalSeconds % 60).padStart(2, "0");
  return `${Math.floor(totalSeconds / 60)}:${seconds}`;
}
