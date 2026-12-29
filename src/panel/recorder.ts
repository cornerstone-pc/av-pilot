import { parseRecorderSettings } from "../actions/recorder-settings";
import { find } from "./find-element";
import { connectKeyPanel } from "./key-panel";

const modeSelect = find(document, "#mode", HTMLSelectElement);

connectKeyPanel({
  deviceKind: "x32",
  fields: [modeSelect],
  showKey({ settings }) {
    const saved = parseRecorderSettings(settings);
    if (!saved.ok) {
      return "";
    }
    modeSelect.value = saved.settings.mode;
    return saved.settings.device;
  },
  readSettings: (device) => ({ device, mode: modeSelect.value }),
});
