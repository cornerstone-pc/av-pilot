import { strips } from "../actions/x32-strips";
import { find } from "./find-element";

export function createStripField(): HTMLSelectElement {
  const stripSelect = find(document, "#strip", HTMLSelectElement);
  stripSelect.replaceChildren(...strips.map(({ address, label }) => new Option(label, address)));
  return stripSelect;
}
