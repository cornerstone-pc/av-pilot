const songsPerPage = 10;

export function countPages(songCount: number): number {
  return Math.ceil(songCount / songsPerPage);
}

export function songNumbersOf(page: number, songCount: number): { first: number; last: number } {
  const first = page * songsPerPage + 1;
  return { first, last: Math.min(first + songsPerPage - 1, songCount) };
}

export function pageOfRow(row: number): number {
  return Math.floor(row / songsPerPage);
}
