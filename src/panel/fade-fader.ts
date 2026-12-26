import { parseFadeFaderSettings } from "../actions/fade-fader-settings";
import { parseDurationSeconds, parseLevelDb } from "./fade-fields";
import { find } from "./find-element";
import { connectKeyPanel } from "./key-panel";
import { createStripField } from "./strip-field";

const stripSelect = createStripField();
const levelInput = find(document, "#level", HTMLInputElement);
const levelErrorLine = find(document, "#level-error", HTMLElement);
const durationInput = find(document, "#duration", HTMLInputElement);
const durationErrorLine = find(document, "#duration-error", HTMLElement);

connectKeyPanel({
  deviceKind: "x32",
  fields: [stripSelect, levelInput, durationInput],
  showKey({ settings }) {
    const saved = parseFadeFaderSettings(settings);
    if (!saved.ok) {
      return "";
    }
    stripSelect.value = saved.settings.strip;
    levelInput.value = String(saved.settings.levelDb);
    durationInput.value = String(saved.settings.durationSeconds);
    return saved.settings.device;
  },
  readSettings(device) {
    const levelDb = parseLevelDb(levelInput.value);
    const durationSeconds = parseDurationSeconds(durationInput.value);
    levelErrorLine.textContent = levelDb === undefined ? "Type a level from -90 to 10 dB." : "";
    durationErrorLine.textContent =
      durationSeconds === undefined ? "Type a duration from 0 to 60 seconds." : "";
    return levelDb === undefined || durationSeconds === undefined
      ? undefined
      : { device, strip: stripSelect.value, levelDb, durationSeconds };
  },
});
