import { describe, expect, it } from "bun:test";
import { parseRawOscSettings, type RawOscSettings } from "../../src/actions/raw-osc-settings";

const settings: RawOscSettings = {
  device: "X32",
  address: "/ch/01/mix/fader",
  args: [{ type: "f", value: 0.5 }],
};

describe("parseRawOscSettings", () => {
  it.each<RawOscSettings>([
    settings,
    { ...settings, args: [] },
    { ...settings, args: [{ type: "i", value: -(2 ** 31) }] },
    { ...settings, args: [{ type: "i", value: 2 ** 31 - 1 }] },
    { ...settings, args: [{ type: "s", value: "" }] },
    {
      ...settings,
      args: [
        { type: "i", value: 1 },
        { type: "f", value: -0.5 },
        { type: "s", value: "Main Vocal" },
        { type: "i", value: 4 },
      ],
    },
  ])("accepts %j", (valid) => {
    expect(parseRawOscSettings(valid)).toEqual({ ok: true, settings: valid });
  });

  it.each([
    ["an empty setting", {}, "device"],
    ["an empty device", { ...settings, device: "" }, "device"],
    ["an address with no leading slash", { ...settings, address: "ch/01/mix/fader" }, "address"],
    ["an address with a space", { ...settings, address: "/ch/01 /mix" }, "address"],
    ["an address that is only a slash", { ...settings, address: "/" }, "address"],
    ["an empty address", { ...settings, address: "" }, "address"],
    ["a fraction as an int", { ...settings, args: [{ type: "i", value: 0.5 }] }, "args"],
    ["an int above 32 bits", { ...settings, args: [{ type: "i", value: 2 ** 31 }] }, "args"],
    ["an int below 32 bits", { ...settings, args: [{ type: "i", value: -(2 ** 31) - 1 }] }, "args"],
    ["an int as text", { ...settings, args: [{ type: "i", value: "abc" }] }, "args"],
    ["an infinite float", { ...settings, args: [{ type: "f", value: Infinity }] }, "args"],
    ["a float above 32 bits", { ...settings, args: [{ type: "f", value: 1e39 }] }, "args"],
    ["a blob", { ...settings, args: [{ type: "b", value: "" }] }, "args"],
    ["five arguments", { ...settings, args: Array(5).fill({ type: "i", value: 1 }) }, "args"],
  ])("rejects %s and names the field", (_case, invalid, field) => {
    expect(parseRawOscSettings(invalid)).toMatchObject({
      ok: false,
      error: { kind: "invalid-settings", message: expect.stringContaining(field) },
    });
  });
});
