import { parseCameraPresetSettings, savePresetActionId } from "../actions/camera-preset-settings";
import { find } from "./find-element";
import { connectKeyPanel } from "./key-panel";
import { parsePreset } from "./preset-field";

const presetInput = find(document, "#preset", HTMLInputElement);
const errorLine = find(document, "#preset-error", HTMLElement);
const holdLine = find(document, "#hold-line", HTMLElement);

connectKeyPanel({
  deviceKind: "ptzoptics",
  fields: [presetInput],
  showKey({ action, settings }) {
    holdLine.hidden = action !== savePresetActionId;
    const saved = parseCameraPresetSettings(settings);
    if (!saved.ok) {
      return "";
    }
    presetInput.value = String(saved.settings.preset);
    return saved.settings.device;
  },
  readSettings(device) {
    const preset = parsePreset(presetInput.value);
    errorLine.textContent =
      preset === undefined ? "Type a whole number from 0 to 89 for the preset." : "";
    return preset === undefined ? undefined : { device, preset };
  },
});
