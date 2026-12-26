import { describe, expect, it } from "bun:test";
import { type MuteState, oppositeState, toMuteState } from "../../src/actions/mute-keys";
import type { OscMessage } from "../../src/devices/x32";

describe("toMuteState", () => {
  it.each<[string, OscMessage["args"], MuteState | undefined, MuteState | undefined]>([
    ["int 0", [{ type: "i", value: 0 }], 0, 1],
    ["int 1", [{ type: "i", value: 1 }], 1, 0],
    ["int 2", [{ type: "i", value: 2 }], undefined, undefined],
    ["a float", [{ type: "f", value: 1 }], undefined, undefined],
    ["a string", [{ type: "s", value: "ON" }], undefined, undefined],
    ["no argument", [], undefined, undefined],
  ])("reads %s", (_case, args, stateWithMutedOne, stateWithMutedZero) => {
    expect(toMuteState(args, 1)).toBe(stateWithMutedOne);
    expect(toMuteState(args, 0)).toBe(stateWithMutedZero);
  });
});

describe("oppositeState", () => {
  it.each<[MuteState, MuteState]>([
    [0, 1],
    [1, 0],
  ])("turns %i into %i", (state, opposite) => {
    expect(oppositeState(state)).toBe(opposite);
  });
});
