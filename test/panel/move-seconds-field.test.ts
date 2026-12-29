import { describe, expect, it } from "bun:test";
import { parseMoveSeconds } from "../../src/panel/move-seconds-field";

describe("parseMoveSeconds", () => {
  it.each([
    ["0", 0],
    ["1.5", 1.5],
    ["10", 10],
  ])("reads %j", (text, seconds) => {
    expect(parseMoveSeconds(text)).toBe(seconds);
  });

  it.each(["", " ", "-1", "11", "long"])("rejects %j", (text) => {
    expect(parseMoveSeconds(text)).toBeUndefined();
  });
});
