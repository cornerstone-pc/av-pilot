import { parseOneSpeakerSettings } from "../actions/one-speaker-settings";
import { find } from "./find-element";
import { connectKeyPanel } from "./key-panel";

const notInUseSelect = find(document, "#group-not-in-use", HTMLSelectElement);
const inUseSelect = find(document, "#group-in-use", HTMLSelectElement);

connectKeyPanel({
  deviceKind: "x32",
  fields: [notInUseSelect, inUseSelect],
  showKey({ settings }) {
    const saved = parseOneSpeakerSettings(settings);
    if (!saved.ok) {
      return "";
    }
    notInUseSelect.value = String(saved.settings.groups.notInUse);
    inUseSelect.value = String(saved.settings.groups.inUse);
    return saved.settings.device;
  },
  readSettings: (device) => ({
    device,
    groups: { notInUse: Number(notInUseSelect.value), inUse: Number(inUseSelect.value) },
  }),
});
