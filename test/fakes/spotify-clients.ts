import { createSpotifyClients } from "../../src/config/spotify-clients";
import { createSpotifyClient, type SpotifyTokens } from "../../src/devices/spotify";

const redirectUri = "http://127.0.0.1:9/callback";

export function openSpotifyClients(url: string) {
  const tokens = new Map<string, SpotifyTokens>();
  const clients = createSpotifyClients(({ name, clientId }) =>
    createSpotifyClient({
      clientId,
      tokenStore: {
        read: async () => tokens.get(name),
        async write(next) {
          if (next === undefined) {
            tokens.delete(name);
          } else {
            tokens.set(name, next);
          }
        },
      },
      accountsUrl: url,
      apiUrl: url,
    }),
  );
  clients.setProfiles([{ kind: "spotify", name: "Spotify", clientId: "booth-client" }]);

  return {
    clients,
    async signIn(): Promise<void> {
      const client = clients.get("Spotify");
      if (client === undefined) {
        throw new Error("The client set has no Spotify device");
      }
      const { authorizeUrl, codeVerifier } = client.startSignIn(redirectUri);
      const response = await fetch(authorizeUrl, { redirect: "manual" });
      const code = new URL(response.headers.get("location") ?? "").searchParams.get("code") ?? "";
      const result = await client.finishSignIn({ code, codeVerifier, redirectUri });
      if (!result.ok) {
        throw new Error(`The sign-in failed: ${result.error.kind}`);
      }
    },
  };
}
