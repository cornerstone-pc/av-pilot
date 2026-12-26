import { describe, expect, it } from "bun:test";
import { setTimeout as delay } from "node:timers/promises";
import { createQueue } from "../../src/config/queue";
import { saveDevices } from "../../src/config/save-devices";
import { createSpotifyTokens } from "../../src/config/spotify-tokens";

const spotify = { kind: "spotify", name: "Spotify", clientId: "booth-client" } as const;
const mixer = { kind: "x32", name: "X32", host: "192.0.2.20", port: 10023 } as const;
const tokens = {
  accessToken: "access",
  refreshToken: "refresh",
  expiresAtMs: 2000,
  authorizedAtMs: 1000,
};

function openSettings(initial: unknown) {
  let settings = initial;
  const enqueue = createQueue();
  const port = {
    async readSettings(): Promise<unknown> {
      const snapshot = settings;
      await delay(1);
      return snapshot;
    },
    async writeSettings(next: unknown): Promise<void> {
      await delay(1);
      settings = next;
    },
  };
  return {
    settings: () => settings,
    spotifyTokens: createSpotifyTokens((task) => enqueue(() => task(port))),
    save: (...devices: object[]) =>
      enqueue(() =>
        saveDevices({ event: "saveDevices", devices }, { ...port, answer: async () => {} }),
      ),
  };
}

describe("createSpotifyTokens", () => {
  it("stores the tokens under their own key and keeps the other settings", async () => {
    const { settings, spotifyTokens } = openSettings({ devices: [spotify], theme: "dark" });
    const store = spotifyTokens.storeOf(spotify);

    expect(await store.read()).toBeUndefined();
    await store.write(tokens);

    expect(await store.read()).toEqual(tokens);
    expect(settings()).toEqual({
      devices: [spotify],
      theme: "dark",
      spotifyTokens: { Spotify: tokens },
    });
  });

  it("removes only the tokens of the device at a sign-out", async () => {
    const other = { ...spotify, name: "Lobby" };
    const { settings, spotifyTokens } = openSettings({
      devices: [spotify, other],
      spotifyTokens: { Spotify: tokens, Lobby: tokens },
    });

    await spotifyTokens.storeOf(spotify).write(undefined);

    expect(settings()).toEqual({ devices: [spotify, other], spotifyTokens: { Lobby: tokens } });
  });

  it("keeps both changes when a token write and a device save start together", async () => {
    const { settings, spotifyTokens, save } = openSettings({ devices: [spotify] });
    const store = spotifyTokens.storeOf(spotify);

    await Promise.all([store.write(tokens), save(spotify, mixer)]);
    expect(settings()).toEqual({ devices: [spotify, mixer], spotifyTokens: { Spotify: tokens } });

    await Promise.all([save(spotify), store.write({ ...tokens, accessToken: "second" })]);
    expect(settings()).toEqual({
      devices: [spotify],
      spotifyTokens: { Spotify: { ...tokens, accessToken: "second" } },
    });
  });

  it.each([
    ["is removed", []],
    ["has another client id", [{ ...spotify, clientId: "other-client" }]],
  ])("stores no tokens after the device %s", async (_case, devices) => {
    const { settings, spotifyTokens, save } = openSettings({ devices: [spotify] });

    await Promise.all([save(...devices), spotifyTokens.storeOf(spotify).write(tokens)]);

    expect(settings()).toEqual({ devices });
  });

  it("lists each Spotify device with its tokens", async () => {
    const lobby = { ...spotify, name: "Lobby" };
    const { spotifyTokens } = openSettings({
      devices: [mixer, spotify, lobby],
      spotifyTokens: { Spotify: tokens },
    });

    expect(await spotifyTokens.list()).toEqual([
      { name: "Spotify", tokens },
      { name: "Lobby", tokens: undefined },
    ]);
  });
});
