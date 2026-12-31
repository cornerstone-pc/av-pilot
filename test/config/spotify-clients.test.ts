import { describe, expect, it } from "bun:test";
import { createSpotifyClients } from "../../src/config/spotify-clients";
import { createSpotifyClient } from "../../src/devices/spotify";

const spotify = { kind: "spotify", name: "Spotify", clientId: "booth-client" } as const;

describe("createSpotifyClients", () => {
  it("keeps the client of a device until its client id changes or the device goes", () => {
    const clients = createSpotifyClients(({ clientId }) =>
      createSpotifyClient({
        clientId,
        tokenStore: { read: async () => undefined, write: async () => {} },
      }),
    );
    expect(clients.get("Spotify")).toBeUndefined();

    clients.setProfiles([spotify]);
    const first = clients.get("Spotify");
    expect(first).toBeDefined();
    clients.setProfiles([{ ...spotify }]);
    expect(clients.get("Spotify")).toBe(first);

    clients.setProfiles([{ ...spotify, clientId: "other-client" }]);
    expect(clients.get("Spotify")).toBeDefined();
    expect(clients.get("Spotify")).not.toBe(first);

    clients.setProfiles([]);
    expect(clients.get("Spotify")).toBeUndefined();
  });

  it("gives the only client for a stale device name", () => {
    const clients = createSpotifyClients(({ clientId }) =>
      createSpotifyClient({
        clientId,
        tokenStore: { read: async () => undefined, write: async () => {} },
      }),
    );
    clients.setProfiles([spotify]);
    expect(clients.get("Booth Spotify")).toBe(clients.get("Spotify"));
    expect(clients.get("")).toBeUndefined();

    clients.setProfiles([spotify, { ...spotify, name: "Youth Spotify" }]);
    expect(clients.get("Booth Spotify")).toBeUndefined();
  });
});
