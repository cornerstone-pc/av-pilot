import { describe, expect, it } from "bun:test";
import { parsePreset } from "../../src/panel/preset-field";

describe("parsePreset", () => {
  it.each([
    ["0", 0],
    ["5", 5],
    ["89", 89],
  ])("reads %j", (text, preset) => {
    expect(parsePreset(text)).toBe(preset);
  });

  it.each(["", " ", "-1", "90", "5.5", "five"])("rejects %j", (text) => {
    expect(parsePreset(text)).toBeUndefined();
  });
});
