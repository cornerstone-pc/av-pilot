import { describe, expect, it } from "bun:test";
import { parseCoverSeconds } from "../../src/panel/cover-seconds-field";

describe("parseCoverSeconds", () => {
  it.each([
    ["0", 0],
    ["1.5", 1.5],
    ["10", 10],
  ])("reads %j", (text, seconds) => {
    expect(parseCoverSeconds(text)).toBe(seconds);
  });

  it.each(["", " ", "-1", "11", "long"])("rejects %j", (text) => {
    expect(parseCoverSeconds(text)).toBeUndefined();
  });
});
