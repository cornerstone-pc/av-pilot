import {
  spotifyProfileSchema,
  type SpotifyTokens,
  type SpotifyTokenStore,
} from "../devices/spotify";
import type { SpotifyProfile } from "./spotify-clients";
import { storedSettingsSchema, type StoredSettings, type WithSettings } from "./stored-settings";

export type StoredSignIn = { name: string; tokens: SpotifyTokens | undefined };

function listSpotifyProfiles({ devices }: Pick<StoredSettings, "devices">): SpotifyProfile[] {
  return devices.flatMap((device) => spotifyProfileSchema.safeParse(device).data ?? []);
}

export function keepTokens(
  { devices, spotifyTokens = {} }: StoredSettings,
  profiles: SpotifyProfile[],
): Record<string, SpotifyTokens> {
  const kept = listSpotifyProfiles({ devices }).filter((stored) =>
    profiles.some(({ name, clientId }) => name === stored.name && clientId === stored.clientId),
  );
  return Object.fromEntries(
    Object.entries(spotifyTokens).filter(([device]) => kept.some(({ name }) => name === device)),
  );
}

export function createSpotifyTokens(withSettings: WithSettings) {
  async function list(): Promise<StoredSignIn[]> {
    const settings = storedSettingsSchema.parse(
      await withSettings(({ readSettings }) => readSettings()),
    );
    return listSpotifyProfiles(settings).map(({ name }) => ({
      name,
      tokens: settings.spotifyTokens?.[name],
    }));
  }

  function storeOf({ name, clientId }: SpotifyProfile): SpotifyTokenStore {
    return {
      read: async () => (await list()).find((signIn) => signIn.name === name)?.tokens,
      write: (tokens) =>
        withSettings(async ({ readSettings, writeSettings }) => {
          const settings = storedSettingsSchema.parse(await readSettings());
          const isStored = listSpotifyProfiles(settings).some(
            (profile) => profile.name === name && profile.clientId === clientId,
          );
          if (!isStored) {
            return;
          }
          const { [name]: _replaced, ...others } = settings.spotifyTokens ?? {};
          await writeSettings({
            ...settings,
            spotifyTokens: tokens === undefined ? others : { ...others, [name]: tokens },
          });
        }),
    };
  }

  return { list, storeOf };
}
