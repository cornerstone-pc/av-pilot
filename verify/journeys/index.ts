import { cameraPresetJourneys } from "./camera-presets";
import { deviceFormJourneys } from "./device-form";
import { fadeFaderJourneys } from "./fade-fader";
import { micStateJourneys } from "./mic-state";
import { muteChannelJourneys } from "./mute-channel";
import { muteGroupJourneys } from "./mute-group";
import { playAtTimestampJourneys } from "./play-at-timestamp";
import { playPauseJourneys } from "./play-pause";
import { rawOscJourneys } from "./raw-osc";
import { recorderJourneys } from "./recorder";
import { spotifySignInJourneys } from "./spotify-sign-in";
import { streamViewJourneys } from "./stream-view";

export const features = [
  { name: "mute-group", journeys: muteGroupJourneys },
  { name: "mute-channel", journeys: muteChannelJourneys },
  { name: "fade-fader", journeys: fadeFaderJourneys },
  { name: "raw-osc", journeys: rawOscJourneys },
  { name: "recorder", journeys: recorderJourneys },
  { name: "device-form", journeys: deviceFormJourneys },
  { name: "camera-presets", journeys: cameraPresetJourneys },
  { name: "spotify-sign-in", journeys: spotifySignInJourneys },
  { name: "play-at-timestamp", journeys: playAtTimestampJourneys },
  { name: "play-pause", journeys: playPauseJourneys },
  { name: "stream-view", journeys: streamViewJourneys },
  { name: "mic-state", journeys: micStateJourneys },
];
