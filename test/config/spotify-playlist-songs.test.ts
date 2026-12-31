import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { readPlaylistSongs } from "../../src/config/spotify-playlist-songs";
import { openSpotifyClients } from "../fakes/spotify-clients";
import { startSpotifyServer } from "../fakes/spotify-server";

const playlistUri = "spotify:playlist:OfferingPlaylist000001";
const firstSong = { uri: "spotify:track:a", name: "A", durationMs: 240_000 };
const secondSong = { uri: "spotify:track:b", name: "B", durationMs: 180_000 };
const manySongs = Array.from({ length: 120 }, (_, index) => ({
  uri: `spotify:track:${index}`,
  name: `Song ${index}`,
  durationMs: 200_000,
}));

describe("readPlaylistSongs", () => {
  let server: Awaited<ReturnType<typeof startSpotifyServer>>;
  let spotify: ReturnType<typeof openSpotifyClients>;
  let failures: string[];

  function read(request: { device?: string; playlistUri?: string } = {}) {
    return readPlaylistSongs(
      { event: "readSpotifyPlaylistSongs", device: "Spotify", playlistUri, ...request },
      { clients: spotify.clients, reportFailure: ({ kind }) => failures.push(kind) },
    );
  }

  beforeEach(async () => {
    failures = [];
    server = await startSpotifyServer({
      playlists: [
        {
          id: "OfferingPlaylist000001",
          name: "Offering",
          tracks: [
            firstSong,
            { uri: "spotify:episode:talk", name: "Talk", durationMs: 900_000 },
            secondSong,
            { uri: "spotify:local:tape", name: "Tape", durationMs: 100_000 },
            firstSong,
          ],
        },
        { id: "many", name: "Many", tracks: manySongs },
      ],
    });
    spotify = openSpotifyClients(server.url);
  });

  afterEach(async () => {
    await server.stop();
  });

  it("answers with each track of the playlist one time", async () => {
    await spotify.signIn();

    expect(await read()).toEqual({
      event: "spotifyPlaylistSongs",
      device: "Spotify",
      playlistUri,
      songs: [firstSong, secondSong],
    });
    expect(failures).toEqual([]);
  });

  it("reads only the first 100 songs", async () => {
    await spotify.signIn();

    const { songs } = await read({ playlistUri: "spotify:playlist:many" });

    expect(songs).toEqual(manySongs.slice(0, 100));
    expect(server.requests().filter(({ url }) => url.includes("/items"))).toHaveLength(2);
  });

  it("answers with no songs for a playlist that Spotify does not know", async () => {
    await spotify.signIn();

    expect(await read({ playlistUri: "spotify:playlist:other" })).toMatchObject({ songs: [] });
    expect(failures).toEqual(["not-found"]);
  });

  it.each([
    ["Spotify", ["not-signed-in"]],
    ["Lobby", []],
  ])("answers with no songs for %s with no sign-in", async (device, reported) => {
    const profile = { kind: "spotify", name: "Spotify", clientId: "booth-client" } as const;
    spotify.clients.setProfiles([profile, { ...profile, name: "Youth Spotify" }]);
    expect(await read({ device })).toMatchObject({ device, songs: [] });
    expect(failures).toEqual(reported);
  });
});
