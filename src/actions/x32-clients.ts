import type { z } from "zod";
import { resolveDeviceName } from "../devices/device-name";
import type { createX32Client, OscMessage, x32ProfileSchema } from "../devices/x32";

export type X32Profile = z.infer<typeof x32ProfileSchema>;
export type X32Client = ReturnType<typeof createX32Client>;
export type X32Clients = ReturnType<typeof createX32Clients>;

type X32Listener = {
  showChange: (device: string, message: OscMessage) => void;
  shownAddresses: (device: string) => string[];
};

export function createX32Clients(openClient: (profile: X32Profile) => X32Client) {
  const connections = new Map<string, { profile: X32Profile; client: X32Client }>();
  const listeners: X32Listener[] = [];

  function subscribe(device: string, client: X32Client, { showChange }: X32Listener): void {
    client.subscribe((message) => showChange(device, message));
  }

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
        for (const listener of listeners) {
          subscribe(profile.name, client, listener);
        }
        connections.set(profile.name, { profile, client });
      }
    }
  }

  function addListener(listener: X32Listener): void {
    listeners.push(listener);
    for (const [device, { client }] of connections) {
      subscribe(device, client, listener);
    }
  }

  function nameOf(device: string): string {
    return resolveDeviceName(device, [...connections.keys()]);
  }

  function get(device: string): X32Client | undefined {
    return connections.get(nameOf(device))?.client;
  }

  function readShownAddresses(device: string): void {
    const client = get(device);
    const name = nameOf(device);
    const addresses = new Set(listeners.flatMap((listener) => listener.shownAddresses(name)));
    for (const address of addresses) {
      void client?.query(address);
    }
  }

  return {
    setProfiles,
    addListener,
    readShownAddresses,
    nameOf,
    get,
  };
}
