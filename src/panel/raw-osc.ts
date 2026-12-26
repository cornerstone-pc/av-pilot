import { maxArgumentCount, parseRawOscSettings } from "../actions/raw-osc-settings";
import { createArgumentRow } from "./argument-row";
import { find } from "./find-element";
import { connectKeyPanel } from "./key-panel";
import { parseAddress } from "./raw-osc-fields";

const addressInput = find(document, "#address", HTMLInputElement);
const addressErrorLine = find(document, "#address-error", HTMLElement);
const argumentRows = Array.from({ length: maxArgumentCount }, (_, index) =>
  createArgumentRow(index + 1),
);

connectKeyPanel({
  deviceKind: "x32",
  fields: [addressInput, ...argumentRows.flatMap(({ fields }) => fields)],
  showKey({ settings }) {
    const saved = parseRawOscSettings(settings);
    if (!saved.ok) {
      return "";
    }
    addressInput.value = saved.settings.address;
    for (const [index, argument] of saved.settings.args.entries()) {
      argumentRows[index]?.show(argument);
    }
    return saved.settings.device;
  },
  readSettings(device) {
    const address = parseAddress(addressInput.value);
    const readings = argumentRows.map((row) => row.read());
    addressErrorLine.textContent =
      address === undefined ? "Type an address that starts with / and has no space." : "";
    return address === undefined || readings.some(({ ok }) => !ok)
      ? undefined
      : { device, address, args: readings.flatMap((reading) => (reading.ok ? reading.args : [])) };
  },
});
