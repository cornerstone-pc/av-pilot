import type { PlaylistSong } from "../config/spotify-messages";
import { find } from "./find-element";
import { formatStartTime, parseSongStartTime } from "./playback-fields";

type StartTimes = Record<string, number>;

function createSongRow({ uri, name, durationMs }: PlaylistSong, positionMs: number) {
  const template = find(document, "#song-row", HTMLTemplateElement);
  const row = document.importNode(template.content, true);
  const startTimeInput = find(row, "input", HTMLInputElement);
  const errorLine = find(row, "[role=alert]", HTMLElement);
  find(row, "[data-name]", HTMLElement).textContent = name;
  startTimeInput.value = formatStartTime(positionMs);

  return {
    element: find(row, ".song", HTMLElement),
    uri,
    readPosition(): number | undefined {
      const reading = parseSongStartTime(startTimeInput.value, durationMs);
      errorLine.textContent = reading.ok ? "" : reading.message;
      return reading.ok ? reading.positionMs : undefined;
    },
  };
}

export function createSongRows() {
  const list = find(document, "#songs", HTMLElement);
  let rows: ReturnType<typeof createSongRow>[] = [];
  let startTimesMs: StartTimes = {};

  function showSongs(songs: PlaylistSong[]): void {
    rows = songs.map((song) => createSongRow(song, startTimesMs[song.uri] ?? 0));
    list.replaceChildren(...rows.map(({ element }) => element));
  }

  return {
    list,
    isEmpty: (): boolean => rows.length === 0,
    showSongs,
    setStartTimes(saved: StartTimes): void {
      startTimesMs = saved;
    },
    readStartTimes(): StartTimes | undefined {
      const next = { ...startTimesMs };
      let isValid = true;
      for (const row of rows) {
        const positionMs = row.readPosition();
        if (positionMs === undefined) {
          isValid = false;
        } else if (positionMs === 0) {
          delete next[row.uri];
        } else {
          next[row.uri] = positionMs;
        }
      }
      if (!isValid) {
        return undefined;
      }
      startTimesMs = next;
      return next;
    },
  };
}
