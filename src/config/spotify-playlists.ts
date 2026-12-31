import type { SpotifyClient, SpotifyClients } from "./spotify-clients";
import type { PlaylistsMessage, PlaylistsRequest } from "./spotify-messages";

type ListResult = Awaited<ReturnType<SpotifyClient["listPlaylists"]>>;

type PlaylistsOptions = {
  clients: Pick<SpotifyClients, "get">;
  reportFailure: (error: Extract<ListResult, { ok: false }>["error"]) => void;
};

const maxPlaylists = 100;

export async function readPlaylists(
  { device }: PlaylistsRequest,
  { clients, reportFailure }: PlaylistsOptions,
): Promise<PlaylistsMessage> {
  const result = await clients.get(device)?.listPlaylists(maxPlaylists);
  if (result?.ok === false) {
    reportFailure(result.error);
  }
  return { event: "spotifyPlaylists", device, playlists: result?.ok ? result.value : [] };
}
