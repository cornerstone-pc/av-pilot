import { parsePlayAtTimestampSettings } from "../actions/play-at-timestamp-settings";
import {
  playbackDevicesMessageSchema,
  playlistSongsMessageSchema,
  playlistsMessageSchema,
  spotifyStatusMessageSchema,
  type PlaybackDevice,
  type PlaybackDevicesRequest,
  type Playlist,
  type PlaylistSong,
  type PlaylistSongsRequest,
  type PlaylistsRequest,
} from "../config/spotify-messages";
import { find } from "./find-element";
import { connectKeyPanel } from "./key-panel";
import { playbackDeviceOptions } from "./playback-device-options";
import { formatStartTime, parseSongStartTime } from "./playback-fields";
import { playlistOptions } from "./playlist-options";
import { songOptions } from "./song-options";
import { createSongRows } from "./song-rows";
import { pluginMessageSchema } from "./stream-deck-messages";

const deviceSelect = find(document, "#device", HTMLSelectElement);
const playlistSelect = find(document, "#playlist", HTMLSelectElement);
const playlistSignInLine = find(document, "#playlist-sign-in", HTMLElement);
const songChoiceSelect = find(document, "#song-choice", HTMLSelectElement);
const oneSongPart = find(document, "#one-song", HTMLElement);
const randomSongPart = find(document, "#random-song", HTMLElement);
const songsErrorLine = find(document, "#songs-error", HTMLElement);
const songRows = createSongRows();
const trackSelect = find(document, "#track", HTMLSelectElement);
const startTimeInput = find(document, "#start-time", HTMLInputElement);
const startTimeErrorLine = find(document, "#start-time-error", HTMLElement);
const playbackDeviceSelect = find(document, "#playback-device", HTMLSelectElement);
let signedOutDevices: string[] = [];
let playlistSongs: PlaylistSong[] = [];

function showPlaylists(playlists: Playlist[], savedUri: string): void {
  playlistSelect.replaceChildren(
    ...playlistOptions(playlists, savedUri).map(({ value, label }) => new Option(label, value)),
  );
  playlistSelect.value = savedUri;
}

function showSongs(songs: PlaylistSong[], savedUri: string): void {
  playlistSongs = songs;
  trackSelect.replaceChildren(
    ...songOptions(songs, savedUri).map(({ value, label }) => new Option(label, value)),
  );
  trackSelect.value = savedUri;
  songRows.showSongs(songs);
}

function showPlaylistSignIn(): void {
  playlistSignInLine.textContent = signedOutDevices.includes(deviceSelect.value)
    ? "Sign in to see the playlists."
    : "";
}

function showPlaybackDevices(devices: PlaybackDevice[], savedId: string): void {
  playbackDeviceSelect.replaceChildren(
    ...playbackDeviceOptions(devices, savedId).map(({ value, label }) => new Option(label, value)),
  );
  playbackDeviceSelect.value = savedId;
}

function isRandomSong(): boolean {
  return songChoiceSelect.value === "random-song";
}

function showSongChoice(): void {
  oneSongPart.hidden = isRandomSong();
  randomSongPart.hidden = !isRandomSong();
}

function readOneSong() {
  const trackUri = trackSelect.value;
  const durationMs = playlistSongs.find(({ uri }) => uri === trackUri)?.durationMs ?? Infinity;
  const reading = parseSongStartTime(startTimeInput.value, durationMs);
  startTimeErrorLine.textContent = reading.ok ? "" : reading.message;
  return trackUri === "" || !reading.ok
    ? undefined
    : { songChoice: "one-song", trackUri, positionMs: reading.positionMs };
}

function readRandomSong() {
  const startTimesMs = songRows.readStartTimes();
  return startTimesMs === undefined ? undefined : { songChoice: "random-song", startTimesMs };
}

showPlaybackDevices([], "");

connectKeyPanel({
  deviceKind: "spotify",
  fields: [
    playlistSelect,
    songChoiceSelect,
    trackSelect,
    startTimeInput,
    songRows.list,
    playbackDeviceSelect,
  ],
  connectFields(socket, sender) {
    function sendToPlugin(
      payload: PlaybackDevicesRequest | PlaylistsRequest | PlaylistSongsRequest,
    ): void {
      socket.send(JSON.stringify({ event: "sendToPlugin", ...sender, payload }));
    }

    function requestDeviceLists(): void {
      const device = deviceSelect.value;
      if (device === "") {
        return;
      }
      sendToPlugin({ event: "readSpotifyPlaybackDevices", device });
      sendToPlugin({ event: "readSpotifyPlaylists", device });
    }

    function requestSongs(): void {
      const device = deviceSelect.value;
      const playlistUri = playlistSelect.value;
      if (device === "" || playlistUri === "") {
        return;
      }
      sendToPlugin({ event: "readSpotifyPlaylistSongs", device, playlistUri });
    }

    songChoiceSelect.addEventListener("change", () => {
      showSongChoice();
      if (playlistSongs.length === 0) {
        requestSongs();
      }
    });
    playlistSelect.addEventListener("change", () => {
      songsErrorLine.textContent = "";
      showSongs([], "");
      requestSongs();
    });
    deviceSelect.addEventListener("change", () => {
      showPlaylistSignIn();
      requestDeviceLists();
    });
    socket.addEventListener("message", ({ data }) => {
      const message = pluginMessageSchema.safeParse(JSON.parse(data));
      if (!message.success) {
        return;
      }
      const { payload } = message.data;
      const status = spotifyStatusMessageSchema.safeParse(payload);
      if (status.success) {
        signedOutDevices = status.data.devices
          .filter(({ signIn }) => signIn === null)
          .map(({ name }) => name);
        showPlaylistSignIn();
        requestDeviceLists();
        if (playlistSongs.length === 0) {
          requestSongs();
        }
      }
      const playlistsReply = playlistsMessageSchema.safeParse(payload);
      if (playlistsReply.success && playlistsReply.data.device === deviceSelect.value) {
        showPlaylists(playlistsReply.data.playlists, playlistSelect.value);
      }
      const songsReply = playlistSongsMessageSchema.safeParse(payload);
      if (
        songsReply.success &&
        songsReply.data.device === deviceSelect.value &&
        songsReply.data.playlistUri === playlistSelect.value
      ) {
        const { songs } = songsReply.data;
        songsErrorLine.textContent =
          songs.length === 0 ? "Spotify gave no songs. Check the sign-in and the playlist." : "";
        showSongs(songs, trackSelect.value);
      }
      const reply = playbackDevicesMessageSchema.safeParse(payload);
      if (reply.success && reply.data.device === deviceSelect.value) {
        showPlaybackDevices(reply.data.playbackDevices, playbackDeviceSelect.value);
      }
    });
  },
  showKey({ settings }) {
    const saved = parsePlayAtTimestampSettings(settings);
    if (!saved.ok) {
      return "";
    }
    const { device, playlistUri, playbackDeviceId = "" } = saved.settings;
    showPlaylists([], playlistUri);
    if (saved.settings.songChoice === "random-song") {
      songChoiceSelect.value = "random-song";
      songRows.setStartTimes(saved.settings.startTimesMs);
    } else {
      showSongs([], saved.settings.trackUri);
      startTimeInput.value = formatStartTime(saved.settings.positionMs);
    }
    showSongChoice();
    showPlaybackDevices([], playbackDeviceId);
    return device;
  },
  readSettings(device) {
    const playlistUri = playlistSelect.value;
    const song = isRandomSong() ? readRandomSong() : readOneSong();
    return playlistUri === "" || song === undefined
      ? undefined
      : {
          device,
          playlistUri,
          ...song,
          playbackDeviceId: playbackDeviceSelect.value || undefined,
        };
  },
});
