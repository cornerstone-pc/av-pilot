import type { Playlist } from "../config/spotify-messages";

export function playlistOptions(
  playlists: Playlist[],
  savedUri: string,
): { value: string; label: string }[] {
  const options = playlists.map(({ uri, name }) => ({ value: uri, label: name }));
  return savedUri === "" || options.some(({ value }) => value === savedUri)
    ? options
    : [...options, { value: savedUri, label: "Saved playlist (not in the list)" }];
}
