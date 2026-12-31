import { describe, expect, it } from "bun:test";
import { songOptions } from "../../src/panel/song-options";

const first = { uri: "spotify:track:first", name: "Offering Song 1", durationMs: 240_000 };
const second = { uri: "spotify:track:second", name: "Offering Song 2", durationMs: 180_000 };
const firstOption = { value: first.uri, label: "Offering Song 1" };
const secondOption = { value: second.uri, label: "Offering Song 2" };

describe("songOptions", () => {
  it.each(["", second.uri])("lists the songs in their order with %j saved", (savedUri) => {
    expect(songOptions([first, second], savedUri)).toEqual([firstOption, secondOption]);
  });

  it("offers nothing with no songs and no saved song", () => {
    expect(songOptions([], "")).toEqual([]);
  });

  it("keeps a saved song that is not in the list", () => {
    expect(songOptions([first], second.uri)).toEqual([
      firstOption,
      { value: second.uri, label: "Saved song (not in the playlist)" },
    ]);
  });
});
