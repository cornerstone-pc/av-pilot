import { muteGroupCount, parseMicStateSettings } from "../actions/mic-state-settings";
import { find } from "./find-element";
import { connectKeyPanel } from "./key-panel";

const groupSelects = Array.from({ length: muteGroupCount }, (_, index) =>
  find(document, `#group-${index + 1}`, HTMLSelectElement),
);

connectKeyPanel({
  deviceKind: "x32",
  fields: groupSelects,
  showKey({ settings }) {
    const saved = parseMicStateSettings(settings);
    if (!saved.ok) {
      return "";
    }
    for (const [index, select] of groupSelects.entries()) {
      select.value = saved.settings.groups[index] ?? "keep";
    }
    return saved.settings.device;
  },
  readSettings: (device) => ({ device, groups: groupSelects.map(({ value }) => value) }),
});
