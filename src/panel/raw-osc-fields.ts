import { rawOscAddress, rawOscArgument, type RawOscArgument } from "../actions/raw-osc-settings";

export function parseAddress(text: string): string | undefined {
  return rawOscAddress.safeParse(text).data;
}

function parseValue(type: string, text: string): string | number | undefined {
  if (type === "s") {
    return text;
  }
  return text.trim() === "" ? undefined : Number(text);
}

export function parseArgument(type: string, text: string): RawOscArgument | undefined {
  return rawOscArgument.safeParse({ type, value: parseValue(type, text) }).data;
}
