import type { PlaylistSong } from "../config/spotify-messages";

export function songOptions(
  songs: PlaylistSong[],
  savedUri: string,
): { value: string; label: string }[] {
  const options = songs.map(({ uri, name }) => ({ value: uri, label: name }));
  return savedUri === "" || options.some(({ value }) => value === savedUri)
    ? options
    : [...options, { value: savedUri, label: "Saved song (not in the playlist)" }];
}
