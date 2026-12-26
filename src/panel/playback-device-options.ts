import type { PlaybackDevice } from "../config/spotify-messages";

export function playbackDeviceOptions(
  devices: PlaybackDevice[],
  savedId: string,
): { value: string; label: string }[] {
  const options = [
    { value: "", label: "Active device" },
    ...devices.map(({ id, name }) => ({ value: id, label: name })),
  ];
  return options.some(({ value }) => value === savedId)
    ? options
    : [...options, { value: savedId, label: `${savedId} (not reported by Spotify)` }];
}
