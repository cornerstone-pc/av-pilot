import type { z } from "zod";
import { resolveDeviceName } from "../devices/device-name";
import type { createSpotifyClient, spotifyProfileSchema } from "../devices/spotify";

export type SpotifyProfile = z.infer<typeof spotifyProfileSchema>;
export type SpotifyClient = ReturnType<typeof createSpotifyClient>;
export type SpotifyClients = ReturnType<typeof createSpotifyClients>;

export function createSpotifyClients(openClient: (profile: SpotifyProfile) => SpotifyClient) {
  let connections = new Map<string, { clientId: string; client: SpotifyClient }>();

  return {
    setProfiles(profiles: SpotifyProfile[]): void {
      connections = new Map(
        profiles.map((profile) => {
          const { name, clientId } = profile;
          const open = connections.get(name);
          const client = open?.clientId === clientId ? open.client : openClient(profile);
          return [name, { clientId, client }];
        }),
      );
    },
    get: (device: string): SpotifyClient | undefined =>
      connections.get(resolveDeviceName(device, [...connections.keys()]))?.client,
  };
}
