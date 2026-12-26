import { parsePlayAtTimestampSettings } from "../actions/play-at-timestamp-settings";
import {
  playbackDevicesMessageSchema,
  playlistSongsMessageSchema,
  spotifyStatusMessageSchema,
  type PlaybackDevice,
  type PlaybackDevicesRequest,
  type PlaylistSongsRequest,
} from "../config/spotify-messages";
import { find } from "./find-element";
import { connectKeyPanel } from "./key-panel";
import { playbackDeviceOptions } from "./playback-device-options";
import {
  formatStartTime,
  linkOf,
  parseSpotifyLink,
  parseStartTime,
  startTimeError,
} from "./playback-fields";
import { createSongRows } from "./song-rows";
import { pluginMessageSchema } from "./stream-deck-messages";

const deviceSelect = find(document, "#device", HTMLSelectElement);
const playlistInput = find(document, "#playlist", HTMLInputElement);
const playlistErrorLine = find(document, "#playlist-error", HTMLElement);
const songChoiceSelect = find(document, "#song-choice", HTMLSelectElement);
const oneSongPart = find(document, "#one-song", HTMLElement);
const randomSongPart = find(document, "#random-song", HTMLElement);
const loadSongsButton = find(document, "#load-songs", HTMLButtonElement);
const songsErrorLine = find(document, "#songs-error", HTMLElement);
const songRows = createSongRows();
const trackInput = find(document, "#track", HTMLInputElement);
const trackErrorLine = find(document, "#track-error", HTMLElement);
const startTimeInput = find(document, "#start-time", HTMLInputElement);
const startTimeErrorLine = find(document, "#start-time-error", HTMLElement);
const playbackDeviceSelect = find(document, "#playback-device", HTMLSelectElement);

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

function readPlaylistUri(): string | undefined {
  const playlistUri = parseSpotifyLink("playlist", playlistInput.value);
  playlistErrorLine.textContent =
    playlistUri === undefined ? "Paste the link of a Spotify playlist." : "";
  return playlistUri;
}

function readOneSong() {
  const trackUri = parseSpotifyLink("track", trackInput.value);
  const positionMs = parseStartTime(startTimeInput.value);
  trackErrorLine.textContent = trackUri === undefined ? "Paste the link of a Spotify track." : "";
  startTimeErrorLine.textContent = positionMs === undefined ? startTimeError : "";
  return trackUri === undefined || positionMs === undefined
    ? undefined
    : { songChoice: "one-song", trackUri, positionMs };
}

function readRandomSong() {
  const startTimesMs = songRows.readStartTimes();
  return startTimesMs === undefined ? undefined : { songChoice: "random-song", startTimesMs };
}

showPlaybackDevices([], "");

connectKeyPanel({
  deviceKind: "spotify",
  fields: [
    playlistInput,
    songChoiceSelect,
    trackInput,
    startTimeInput,
    songRows.list,
    playbackDeviceSelect,
  ],
  connectFields(socket, sender) {
    function requestPlaybackDevices(): void {
      if (deviceSelect.value === "") {
        return;
      }
      const payload: PlaybackDevicesRequest = {
        event: "readSpotifyPlaybackDevices",
        device: deviceSelect.value,
      };
      socket.send(JSON.stringify({ event: "sendToPlugin", ...sender, payload }));
    }

    function requestSongs(): void {
      const playlistUri = parseSpotifyLink("playlist", playlistInput.value);
      if (deviceSelect.value === "" || playlistUri === undefined) {
        return;
      }
      const payload: PlaylistSongsRequest = {
        event: "readSpotifyPlaylistSongs",
        device: deviceSelect.value,
        playlistUri,
      };
      socket.send(JSON.stringify({ event: "sendToPlugin", ...sender, payload }));
    }

    songChoiceSelect.addEventListener("change", showSongChoice);
    playlistInput.addEventListener("change", () => {
      songsErrorLine.textContent = "";
      songRows.showSongs([]);
    });
    loadSongsButton.addEventListener("click", () => {
      readPlaylistUri();
      songsErrorLine.textContent = deviceSelect.value === "" ? "Pick a device first." : "";
      requestSongs();
    });
    deviceSelect.addEventListener("change", requestPlaybackDevices);
    socket.addEventListener("message", ({ data }) => {
      const message = pluginMessageSchema.safeParse(JSON.parse(data));
      if (!message.success) {
        return;
      }
      const { payload } = message.data;
      if (spotifyStatusMessageSchema.safeParse(payload).success) {
        requestPlaybackDevices();
        if (isRandomSong() && songRows.isEmpty()) {
          requestSongs();
        }
      }
      const songsReply = playlistSongsMessageSchema.safeParse(payload);
      if (
        songsReply.success &&
        songsReply.data.device === deviceSelect.value &&
        songsReply.data.playlistUri === parseSpotifyLink("playlist", playlistInput.value)
      ) {
        const { songs } = songsReply.data;
        songsErrorLine.textContent =
          songs.length === 0 ? "Spotify gave no songs. Check the sign-in and the playlist." : "";
        songRows.showSongs(songs);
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
    playlistInput.value = linkOf(playlistUri);
    if (saved.settings.songChoice === "random-song") {
      songChoiceSelect.value = "random-song";
      songRows.setStartTimes(saved.settings.startTimesMs);
    } else {
      trackInput.value = linkOf(saved.settings.trackUri);
      startTimeInput.value = formatStartTime(saved.settings.positionMs);
    }
    showSongChoice();
    showPlaybackDevices([], playbackDeviceId);
    return device;
  },
  readSettings(device) {
    const playlistUri = readPlaylistUri();
    const song = isRandomSong() ? readRandomSong() : readOneSong();
    return playlistUri === undefined || song === undefined
      ? undefined
      : {
          device,
          playlistUri,
          ...song,
          playbackDeviceId: playbackDeviceSelect.value || undefined,
        };
  },
});
