import { parsePlayAtTimestampSettings } from "../actions/play-at-timestamp-settings";
import {
  playbackDevicesMessageSchema,
  spotifyStatusMessageSchema,
  type PlaybackDevice,
  type PlaybackDevicesRequest,
} from "../config/spotify-messages";
import { find } from "./find-element";
import { connectKeyPanel } from "./key-panel";
import { playbackDeviceOptions } from "./playback-device-options";
import { formatStartTime, linkOf, parseSpotifyLink, parseStartTime } from "./playback-fields";
import { pluginMessageSchema } from "./stream-deck-messages";

const deviceSelect = find(document, "#device", HTMLSelectElement);
const playlistInput = find(document, "#playlist", HTMLInputElement);
const playlistErrorLine = find(document, "#playlist-error", HTMLElement);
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

showPlaybackDevices([], "");

connectKeyPanel({
  deviceKind: "spotify",
  fields: [playlistInput, trackInput, startTimeInput, playbackDeviceSelect],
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

    deviceSelect.addEventListener("change", requestPlaybackDevices);
    socket.addEventListener("message", ({ data }) => {
      const message = pluginMessageSchema.safeParse(JSON.parse(data));
      if (!message.success) {
        return;
      }
      const { payload } = message.data;
      if (spotifyStatusMessageSchema.safeParse(payload).success) {
        requestPlaybackDevices();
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
    const { device, playlistUri, trackUri, positionMs, playbackDeviceId = "" } = saved.settings;
    playlistInput.value = linkOf(playlistUri);
    trackInput.value = linkOf(trackUri);
    startTimeInput.value = formatStartTime(positionMs);
    showPlaybackDevices([], playbackDeviceId);
    return device;
  },
  readSettings(device) {
    const playlistUri = parseSpotifyLink("playlist", playlistInput.value);
    const trackUri = parseSpotifyLink("track", trackInput.value);
    const positionMs = parseStartTime(startTimeInput.value);
    playlistErrorLine.textContent =
      playlistUri === undefined ? "Paste the link of a Spotify playlist." : "";
    trackErrorLine.textContent = trackUri === undefined ? "Paste the link of a Spotify track." : "";
    startTimeErrorLine.textContent =
      positionMs === undefined ? "Type a start time such as 1:15, or leave it empty." : "";
    return playlistUri === undefined || trackUri === undefined || positionMs === undefined
      ? undefined
      : {
          device,
          playlistUri,
          trackUri,
          positionMs,
          playbackDeviceId: playbackDeviceSelect.value || undefined,
        };
  },
});
