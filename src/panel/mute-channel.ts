import { parseMuteChannelSettings } from "../actions/mute-channel-settings";
import { find } from "./find-element";
import { connectKeyPanel } from "./key-panel";
import { createStripField } from "./strip-field";

const stripSelect = createStripField();
const modeSelect = find(document, "#mode", HTMLSelectElement);

connectKeyPanel({
  deviceKind: "x32",
  fields: [stripSelect, modeSelect],
  showKey({ settings }) {
    const saved = parseMuteChannelSettings(settings);
    if (!saved.ok) {
      return "";
    }
    stripSelect.value = saved.settings.strip;
    modeSelect.value = saved.settings.mode;
    return saved.settings.device;
  },
  readSettings: (device) => ({
    device,
    strip: stripSelect.value,
    mode: modeSelect.value,
  }),
});
