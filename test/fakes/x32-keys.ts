import type { X32Clients, X32Profile } from "../../src/actions/x32-clients";

export function withProfiles<Keys extends { readConsoles: () => Promise<void> }>(
  clients: X32Clients,
  keys: Keys,
) {
  return {
    ...keys,
    async setProfiles(profiles: X32Profile[]): Promise<void> {
      clients.setProfiles(profiles);
      await keys.readConsoles();
    },
  };
}
