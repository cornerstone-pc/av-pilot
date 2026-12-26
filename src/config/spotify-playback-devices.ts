import type { SpotifyClient, SpotifyClients } from "./spotify-clients";
import type { PlaybackDevicesMessage, PlaybackDevicesRequest } from "./spotify-messages";

type ListResult = Awaited<ReturnType<SpotifyClient["listDevices"]>>;

type PlaybackDevicesOptions = {
  clients: Pick<SpotifyClients, "get">;
  reportFailure: (error: Extract<ListResult, { ok: false }>["error"]) => void;
};

export async function readPlaybackDevices(
  { device }: PlaybackDevicesRequest,
  { clients, reportFailure }: PlaybackDevicesOptions,
): Promise<PlaybackDevicesMessage> {
  const result = await clients.get(device)?.listDevices();
  if (result?.ok === false) {
    reportFailure(result.error);
  }
  const devices = result?.ok ? result.value : [];
  return {
    event: "spotifyPlaybackDevices",
    device,
    playbackDevices: devices.flatMap(({ id, name }) => (id === null ? [] : [{ id, name }])),
  };
}
