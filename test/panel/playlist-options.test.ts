import { describe, expect, it } from "bun:test";
import { playlistOptions } from "../../src/panel/playlist-options";

const offering = { uri: "spotify:playlist:offering", name: "Offering" };
const greeting = { uri: "spotify:playlist:greeting", name: "Greeting" };
const offeringOption = { value: offering.uri, label: "Offering" };
const greetingOption = { value: greeting.uri, label: "Greeting" };

describe("playlistOptions", () => {
  it.each(["", greeting.uri])("lists the playlists in their order with %j saved", (savedUri) => {
    expect(playlistOptions([offering, greeting], savedUri)).toEqual([
      offeringOption,
      greetingOption,
    ]);
  });

  it("offers nothing with no playlists and no saved playlist", () => {
    expect(playlistOptions([], "")).toEqual([]);
  });

  it("keeps a saved playlist that is not in the list", () => {
    expect(playlistOptions([offering], greeting.uri)).toEqual([
      offeringOption,
      { value: greeting.uri, label: "Saved playlist (not in the list)" },
    ]);
  });
});
