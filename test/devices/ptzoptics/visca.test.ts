import { describe, expect, it } from "bun:test";
import {
  decodeReply,
  encodePresetRecall,
  encodePresetSave,
  splitFrames,
} from "../../../src/devices/ptzoptics/visca";

function bytes(hex: string): Buffer {
  return Buffer.from(hex.replaceAll(" ", ""), "hex");
}

describe("preset commands", () => {
  it.each([
    [0, "81 01 04 3F 02 00 FF"],
    [5, "81 01 04 3F 02 05 FF"],
    [89, "81 01 04 3F 02 59 FF"],
  ])("encodes a recall of preset %d", (preset, command) => {
    expect(encodePresetRecall(preset)).toEqual(bytes(command));
  });

  it("encodes a save of preset 16", () => {
    expect(encodePresetSave(16)).toEqual(bytes("81 01 04 3F 01 10 FF"));
  });
});

describe("decodeReply", () => {
  it.each([
    ["90 40 FF", { kind: "ack" }],
    ["90 41 FF", { kind: "ack" }],
    ["90 52 FF", { kind: "completion" }],
    ["90 60 02 FF", { kind: "syntax-error" }],
    ["90 61 41 FF", { kind: "not-executable" }],
    ["90 60 03 FF", { kind: "unrecognized", hex: "906003ff" }],
    ["90 50 02 FF", { kind: "unrecognized", hex: "905002ff" }],
    ["A0 41 FF", { kind: "unrecognized", hex: "a041ff" }],
    ["FF", { kind: "unrecognized", hex: "ff" }],
  ] as const)("decodes %s", (frame, reply) => {
    expect(decodeReply(bytes(frame))).toEqual(reply);
  });
});

describe("splitFrames", () => {
  it.each([
    ["no bytes", "", [], ""],
    ["one frame", "90 41 FF", ["90 41 FF"], ""],
    ["several frames", "90 41 FF 90 51 FF", ["90 41 FF", "90 51 FF"], ""],
    ["a part of a frame", "90 41", [], "90 41"],
    ["a frame and a part of the next", "90 41 FF 90", ["90 41 FF"], "90"],
  ])("splits %s", (_case, input, frames, rest) => {
    expect(splitFrames(bytes(input))).toEqual({ frames: frames.map(bytes), rest: bytes(rest) });
  });

  it("joins a frame from two chunks", () => {
    const { rest } = splitFrames(bytes("90 60"));
    expect(splitFrames(Buffer.concat([rest, bytes("02 FF")]))).toEqual({
      frames: [bytes("90 60 02 FF")],
      rest: bytes(""),
    });
  });
});
