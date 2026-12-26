import { describe, expect, it } from "bun:test";
import { faderLevelFromDb } from "../../../src/devices/x32";

describe("faderLevelFromDb", () => {
  it.each([
    [10, 1023],
    [0, 767],
    [-10, 512],
    [-30, 256],
    [-60, 64],
    [-75, 32],
    [-90, 0],
  ])("converts %d dB to step %d of 1023", (db, step) => {
    expect(faderLevelFromDb(db)).toBe(step / 1023);
  });

  it.each([
    [0, 0.75],
    [-10, 0.5],
    [-30, 0.25],
    [-60, 0.0625],
  ])("keeps %d dB within half a step of %d", (db, level) => {
    expect(Math.abs(faderLevelFromDb(db) - level)).toBeLessThanOrEqual(0.5 / 1023);
  });

  it.each([
    [11, 1],
    [Number.POSITIVE_INFINITY, 1],
    [-91, 0],
    [Number.NEGATIVE_INFINITY, 0],
  ])("limits %d dB to %d", (db, level) => {
    expect(faderLevelFromDb(db)).toBe(level);
  });
});
