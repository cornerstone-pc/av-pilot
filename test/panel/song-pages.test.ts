import { describe, expect, it } from "bun:test";
import { countPages, pageOfRow, songNumbersOf } from "../../src/panel/song-pages";

describe("countPages", () => {
  it.each([
    [0, 0],
    [1, 1],
    [10, 1],
    [11, 2],
    [87, 9],
    [100, 10],
  ])("splits %i songs into %i pages", (songCount, pageCount) => {
    expect(countPages(songCount)).toBe(pageCount);
  });
});

describe("songNumbersOf", () => {
  it.each([
    [0, 25, { first: 1, last: 10 }],
    [1, 25, { first: 11, last: 20 }],
    [2, 25, { first: 21, last: 25 }],
    [1, 20, { first: 11, last: 20 }],
    [0, 3, { first: 1, last: 3 }],
  ])("gives the song numbers of the page at index %i of %i songs", (page, songCount, numbers) => {
    expect(songNumbersOf(page, songCount)).toEqual(numbers);
  });
});

describe("pageOfRow", () => {
  it.each([
    [0, 0],
    [9, 0],
    [10, 1],
    [24, 2],
  ])("puts the row at index %i on the page at index %i", (row, page) => {
    expect(pageOfRow(row)).toBe(page);
  });
});
