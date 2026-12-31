import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { readPlaybackDevices } from "../../src/config/spotify-playback-devices";
import { openSpotifyClients } from "../fakes/spotify-clients";
import { startSpotifyServer } from "../fakes/spotify-server";

describe("readPlaybackDevices", () => {
  let server: Awaited<ReturnType<typeof startSpotifyServer>>;
  let spotify: ReturnType<typeof openSpotifyClients>;
  let failures: string[];

  function read(device: string) {
    return readPlaybackDevices(
      { event: "readSpotifyPlaybackDevices", device },
      { clients: spotify.clients, reportFailure: ({ kind }) => failures.push(kind) },
    );
  }

  beforeEach(async () => {
    failures = [];
    server = await startSpotifyServer({
      conditions: {
        devices: [
          { id: "booth-mac", name: "Booth Mac", isActive: true },
          { id: "lobby-mac", name: "Lobby Mac", isActive: false },
          { id: null, name: "Car", isActive: false },
        ],
      },
    });
    spotify = openSpotifyClients(server.url);
  });

  afterEach(async () => {
    await server.stop();
  });

  it("answers with only the id and the name of each device that has an id", async () => {
    await spotify.signIn();

    expect(await read("Spotify")).toEqual({
      event: "spotifyPlaybackDevices",
      device: "Spotify",
      playbackDevices: [
        { id: "booth-mac", name: "Booth Mac" },
        { id: "lobby-mac", name: "Lobby Mac" },
      ],
    });
    expect(failures).toEqual([]);
  });

  it.each([
    ["Spotify", ["not-signed-in"]],
    ["Lobby", []],
  ])("answers with no devices for %s with no sign-in", async (device, reported) => {
    const profile = { kind: "spotify", name: "Spotify", clientId: "booth-client" } as const;
    spotify.clients.setProfiles([profile, { ...profile, name: "Youth Spotify" }]);
    expect(await read(device)).toEqual({
      event: "spotifyPlaybackDevices",
      device,
      playbackDevices: [],
    });
    expect(failures).toEqual(reported);
  });
});
