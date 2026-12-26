import { parsePlayPauseSettings } from "../actions/play-pause-settings";
import { find } from "./find-element";
import { connectKeyPanel } from "./key-panel";

const modeSelect = find(document, "#mode", HTMLSelectElement);

connectKeyPanel({
  deviceKind: "spotify",
  fields: [modeSelect],
  showKey({ settings }) {
    const saved = parsePlayPauseSettings(settings);
    if (!saved.ok) {
      return "";
    }
    modeSelect.value = saved.settings.mode;
    return saved.settings.device;
  },
  readSettings: (device) => ({ device, mode: modeSelect.value }),
});
