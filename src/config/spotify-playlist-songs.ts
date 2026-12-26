import type { SpotifyClient, SpotifyClients } from "./spotify-clients";
import type { PlaylistSongsMessage, PlaylistSongsRequest } from "./spotify-messages";

type ListResult = Awaited<ReturnType<SpotifyClient["listPlaylistSongs"]>>;

type PlaylistSongsOptions = {
  clients: Pick<SpotifyClients, "get">;
  reportFailure: (error: Extract<ListResult, { ok: false }>["error"]) => void;
};

const maxSongs = 100;

export async function listPlaylistTracks(
  client: SpotifyClient,
  playlistUri: string,
): Promise<ListResult> {
  const playlistId = playlistUri.replace("spotify:playlist:", "");
  const result = await client.listPlaylistSongs(playlistId, maxSongs);
  if (!result.ok) {
    return result;
  }
  const tracks = result.value.filter(({ uri }) => uri.startsWith("spotify:track:"));
  return { ok: true, value: [...new Map(tracks.map((track) => [track.uri, track])).values()] };
}

export async function readPlaylistSongs(
  { device, playlistUri }: PlaylistSongsRequest,
  { clients, reportFailure }: PlaylistSongsOptions,
): Promise<PlaylistSongsMessage> {
  const client = clients.get(device);
  const result = client && (await listPlaylistTracks(client, playlistUri));
  if (result?.ok === false) {
    reportFailure(result.error);
  }
  return {
    event: "spotifyPlaylistSongs",
    device,
    playlistUri,
    songs: result?.ok ? result.value : [],
  };
}
