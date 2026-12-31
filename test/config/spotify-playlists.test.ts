import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { readPlaylists } from "../../src/config/spotify-playlists";
import { openSpotifyClients } from "../fakes/spotify-clients";
import { startSpotifyServer } from "../fakes/spotify-server";

const manyPlaylists = Array.from({ length: 120 }, (_, index) => ({
  id: `${index}`,
  name: `Playlist ${index}`,
  tracks: [],
}));

describe("readPlaylists", () => {
  let server: Awaited<ReturnType<typeof startSpotifyServer>>;
  let spotify: ReturnType<typeof openSpotifyClients>;
  let failures: string[];

  function read(device: string) {
    return readPlaylists(
      { event: "readSpotifyPlaylists", device },
      { clients: spotify.clients, reportFailure: ({ kind }) => failures.push(kind) },
    );
  }

  beforeEach(async () => {
    failures = [];
    server = await startSpotifyServer({
      playlists: [
        { id: "offering", name: "Offering", tracks: [] },
        { id: "greeting", name: "Greeting", tracks: [] },
      ],
    });
    spotify = openSpotifyClients(server.url);
  });

  afterEach(async () => {
    await server.stop();
  });

  it("answers with the link and the name of each playlist in the order of Spotify", async () => {
    await spotify.signIn();

    expect(await read("Spotify")).toEqual({
      event: "spotifyPlaylists",
      device: "Spotify",
      playlists: [
        { uri: "spotify:playlist:offering", name: "Offering" },
        { uri: "spotify:playlist:greeting", name: "Greeting" },
      ],
    });
    expect(failures).toEqual([]);
  });

  it("reads only the first 100 playlists", async () => {
    server.setPlaylists(manyPlaylists);
    await spotify.signIn();

    const { playlists } = await read("Spotify");

    expect(playlists.map(({ name }) => name)).toEqual(
      manyPlaylists.slice(0, 100).map(({ name }) => name),
    );
    expect(server.requests().filter(({ url }) => url.startsWith("/v1/me/playlists"))).toHaveLength(
      2,
    );
  });

  it.each([
    ["Spotify", ["not-signed-in"]],
    ["Lobby", []],
  ])("answers with no playlists for %s with no sign-in", async (device, reported) => {
    const profile = { kind: "spotify", name: "Spotify", clientId: "booth-client" } as const;
    spotify.clients.setProfiles([profile, { ...profile, name: "Youth Spotify" }]);
    expect(await read(device)).toEqual({ event: "spotifyPlaylists", device, playlists: [] });
    expect(failures).toEqual(reported);
  });
});
