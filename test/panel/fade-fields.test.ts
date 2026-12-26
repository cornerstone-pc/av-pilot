import { describe, expect, it } from "bun:test";
import { parseDurationSeconds, parseLevelDb } from "../../src/panel/fade-fields";

describe("parseLevelDb", () => {
  it.each([
    ["-90", -90],
    ["-7.5", -7.5],
    ["0", 0],
    ["10", 10],
  ])("reads %j", (text, level) => {
    expect(parseLevelDb(text)).toBe(level);
  });

  it.each(["", " ", "-90.5", "10.5", "loud"])("rejects %j", (text) => {
    expect(parseLevelDb(text)).toBeUndefined();
  });
});

describe("parseDurationSeconds", () => {
  it.each([
    ["0", 0],
    ["1.5", 1.5],
    ["60", 60],
  ])("reads %j", (text, duration) => {
    expect(parseDurationSeconds(text)).toBe(duration);
  });

  it.each(["", " ", "-1", "61", "long"])("rejects %j", (text) => {
    expect(parseDurationSeconds(text)).toBeUndefined();
  });
});
