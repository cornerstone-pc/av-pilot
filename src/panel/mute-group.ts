import { parseMuteGroupSettings } from "../actions/mute-group-settings";
import { find } from "./find-element";
import { connectKeyPanel } from "./key-panel";

const groupSelect = find(document, "#group", HTMLSelectElement);
const modeSelect = find(document, "#mode", HTMLSelectElement);

connectKeyPanel({
  deviceKind: "x32",
  fields: [groupSelect, modeSelect],
  showKey({ settings }) {
    const saved = parseMuteGroupSettings(settings);
    if (!saved.ok) {
      return "";
    }
    groupSelect.value = String(saved.settings.group);
    modeSelect.value = saved.settings.mode;
    return saved.settings.device;
  },
  readSettings: (device) => ({
    device,
    group: Number(groupSelect.value),
    mode: modeSelect.value,
  }),
});
