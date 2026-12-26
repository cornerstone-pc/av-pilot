import { describe, expect, it } from "bun:test";
import { parseAddress, parseArgument } from "../../src/panel/raw-osc-fields";

describe("parseAddress", () => {
  it("reads an address", () => {
    expect(parseAddress("/ch/01/mix/fader")).toBe("/ch/01/mix/fader");
  });

  it.each(["", "/", "ch/01/mix/fader", "/ch/01 /mix"])("rejects %j", (text) => {
    expect(parseAddress(text)).toBeUndefined();
  });
});

describe("parseArgument", () => {
  it.each([
    ["i", "1", { type: "i", value: 1 }],
    ["i", "-2147483648", { type: "i", value: -2147483648 }],
    ["f", "0.5", { type: "f", value: 0.5 }],
    ["f", "1", { type: "f", value: 1 }],
    ["s", "Main Vocal", { type: "s", value: "Main Vocal" }],
    ["s", "12", { type: "s", value: "12" }],
    ["s", "", { type: "s", value: "" }],
  ] as const)("reads the type %s with %j", (type, text, argument) => {
    expect(parseArgument(type, text)).toEqual(argument);
  });

  it.each([
    ["i", "abc"],
    ["i", ""],
    ["i", " "],
    ["i", "0.5"],
    ["i", "2147483648"],
    ["f", "abc"],
    ["f", ""],
    ["f", "Infinity"],
    ["f", "1e39"],
  ])("rejects the type %s with %j", (type, text) => {
    expect(parseArgument(type, text)).toBeUndefined();
  });
});
