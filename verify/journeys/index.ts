import { cameraPresetJourneys } from "./camera-presets";
import { deviceFormJourneys } from "./device-form";
import { muteChannelJourneys } from "./mute-channel";
import { muteGroupJourneys } from "./mute-group";

export const features = [
  { name: "mute-group", journeys: muteGroupJourneys },
  { name: "mute-channel", journeys: muteChannelJourneys },
  { name: "device-form", journeys: deviceFormJourneys },
  { name: "camera-presets", journeys: cameraPresetJourneys },
];
