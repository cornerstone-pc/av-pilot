import { describe, expect, it } from "bun:test";
import { readSpotifyHosts } from "../../src/config/spotify-hosts";

function read(env: Record<string, string>) {
  const rejected: string[] = [];
  return { hosts: readSpotifyHosts(env, (variable) => rejected.push(variable)), rejected };
}

describe("readSpotifyHosts", () => {
  it("gives no host without the variables, so the client uses the Spotify hosts", () => {
    expect(read({})).toEqual({ hosts: {}, rejected: [] });
  });

  it("accepts 127.0.0.1 over http", () => {
    expect(
      read({
        AV_PILOT_SPOTIFY_ACCOUNTS_URL: "http://127.0.0.1:50001",
        AV_PILOT_SPOTIFY_API_URL: "http://127.0.0.1:50002",
      }),
    ).toEqual({
      hosts: { accountsUrl: "http://127.0.0.1:50001", apiUrl: "http://127.0.0.1:50002" },
      rejected: [],
    });
  });

  it.each([
    "",
    "https://127.0.0.1:50001",
    "http://localhost:50001",
    "http://192.0.2.10:50001",
    "http://127.0.0.1.example.com",
    "http://127.0.0.1@example.com",
    "http://127.0.0.1:50001@example.com",
    "http://user@127.0.0.1:50001",
    "http://127.0.0.1:50001/path",
    "http://127.0.0.1:50001\n",
    "127.0.0.1:50001",
  ])("ignores %j and reports the variable", (value) => {
    expect(read({ AV_PILOT_SPOTIFY_ACCOUNTS_URL: value, AV_PILOT_SPOTIFY_API_URL: value })).toEqual(
      {
        hosts: {},
        rejected: ["AV_PILOT_SPOTIFY_ACCOUNTS_URL", "AV_PILOT_SPOTIFY_API_URL"],
      },
    );
  });
});
