import type { PlaylistSong } from "../config/spotify-messages";
import { find } from "./find-element";
import { formatStartTime, parseSongStartTime } from "./playback-fields";
import { countPages, pageOfRow, songNumbersOf } from "./song-pages";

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
  const pageControls = find(document, "#song-pages", HTMLElement);
  const previousButton = find(document, "#previous-songs", HTMLButtonElement);
  const songNumbersLine = find(document, "#song-numbers", HTMLElement);
  const nextButton = find(document, "#next-songs", HTMLButtonElement);
  let rows: ReturnType<typeof createSongRow>[] = [];
  let startTimesMs: StartTimes = {};
  let currentPage = 0;

  function showPage(page: number): void {
    currentPage = page;
    for (const [index, { element }] of rows.entries()) {
      element.hidden = pageOfRow(index) !== page;
    }
    const pageCount = countPages(rows.length);
    const { first, last } = songNumbersOf(page, rows.length);
    pageControls.hidden = pageCount <= 1;
    songNumbersLine.textContent = `Songs ${first} to ${last} of ${rows.length}`;
    previousButton.disabled = page === 0;
    nextButton.disabled = page === pageCount - 1;
  }

  function showSongs(songs: PlaylistSong[]): void {
    rows = songs.map((song) => createSongRow(song, startTimesMs[song.uri] ?? 0));
    list.replaceChildren(...rows.map(({ element }) => element));
    showPage(0);
  }

  previousButton.addEventListener("click", () => showPage(currentPage - 1));
  nextButton.addEventListener("click", () => showPage(currentPage + 1));

  return {
    list,
    isEmpty: (): boolean => rows.length === 0,
    showSongs,
    setStartTimes(saved: StartTimes): void {
      startTimesMs = saved;
    },
    readStartTimes(): StartTimes | undefined {
      const next = { ...startTimesMs };
      let firstInvalidRow: number | undefined;
      for (const [index, row] of rows.entries()) {
        const positionMs = row.readPosition();
        if (positionMs === undefined) {
          firstInvalidRow ??= index;
        } else if (positionMs === 0) {
          delete next[row.uri];
        } else {
          next[row.uri] = positionMs;
        }
      }
      if (firstInvalidRow !== undefined) {
        showPage(pageOfRow(firstInvalidRow));
        return undefined;
      }
      startTimesMs = next;
      return next;
    },
  };
}
