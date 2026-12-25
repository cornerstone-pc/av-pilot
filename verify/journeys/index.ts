import { cameraPresetJourneys } from "./camera-presets";
import { deviceFormJourneys } from "./device-form";
import { muteGroupJourneys } from "./mute-group";

export const features = [
  { name: "mute-group", journeys: muteGroupJourneys },
  { name: "device-form", journeys: deviceFormJourneys },
  { name: "camera-presets", journeys: cameraPresetJourneys },
];
