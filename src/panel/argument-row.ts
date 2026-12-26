import type { RawOscArgument } from "../actions/raw-osc-settings";
import { find } from "./find-element";
import { parseArgument } from "./raw-osc-fields";

const noArgument = "none";
const intError = "Type a whole number from -2147483648 to 2147483647.";
const floatError = "Type a number.";

type ArgumentReading = { ok: true; args: RawOscArgument[] } | { ok: false };

export function createArgumentRow(number: number) {
  const template = find(document, "#argument-row", HTMLTemplateElement);
  const row = document.importNode(template.content, true);
  const name = find(row, "[data-name]", HTMLElement);
  const typeSelect = find(row, "select", HTMLSelectElement);
  const valueInput = find(row, "input", HTMLInputElement);
  const errorLine = find(row, "[role=alert]", HTMLElement);
  name.textContent = `Argument ${number}`;
  typeSelect.ariaLabel = `Argument ${number} type`;
  valueInput.ariaLabel = `Argument ${number} value`;
  errorLine.id = `argument-${number}-error`;
  find(document, "#arguments", HTMLElement).append(row);

  return {
    fields: [typeSelect, valueInput],
    show({ type, value }: RawOscArgument): void {
      typeSelect.value = type;
      valueInput.value = String(value);
    },
    read(): ArgumentReading {
      errorLine.textContent = "";
      if (typeSelect.value === noArgument) {
        return { ok: true, args: [] };
      }
      const argument = parseArgument(typeSelect.value, valueInput.value);
      if (argument === undefined) {
        errorLine.textContent = typeSelect.value === "i" ? intError : floatError;
        return { ok: false };
      }
      return { ok: true, args: [argument] };
    },
  };
}
