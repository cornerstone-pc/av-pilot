import type { z } from "zod";
import type { createX32Client, OscMessage, x32ProfileSchema } from "../devices/x32";

export type X32Profile = z.infer<typeof x32ProfileSchema>;
export type X32Client = ReturnType<typeof createX32Client>;
export type OpenX32Client = (profile: X32Profile) => X32Client;

export function createX32Clients(
  openClient: OpenX32Client,
  onMessage?: (device: string, message: OscMessage) => void,
) {
  const connections = new Map<string, { profile: X32Profile; client: X32Client }>();

  function setProfiles(profiles: X32Profile[]): void {
    for (const [name, { profile, client }] of connections) {
      const isKept = profiles.some(
        (next) => next.name === name && next.host === profile.host && next.port === profile.port,
      );
      if (!isKept) {
        connections.delete(name);
        void client.close();
      }
    }
    for (const profile of profiles) {
      if (!connections.has(profile.name)) {
        const client = openClient(profile);
        if (onMessage !== undefined) {
          client.subscribe((message) => onMessage(profile.name, message));
        }
        connections.set(profile.name, { profile, client });
      }
    }
  }

  return {
    setProfiles,
    get: (device: string): X32Client | undefined => connections.get(device)?.client,
  };
}
