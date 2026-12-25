import { describe, expect, it } from "bun:test";
import { parseCommand } from "../../verify/command";

describe("parseCommand", () => {
  it.each([
    [["doctor"], { kind: "doctor" as const }],
    [["--", "list"], { kind: "list" as const }],
    [["mute-group"], { kind: "run" as const, feature: "mute-group" }],
    [
      ["mute-group/toggle", "--evidence", "out"],
      { kind: "run" as const, feature: "mute-group", journey: "toggle", evidence: "out" },
    ],
  ])("reads %j", (args, command) => {
    expect(parseCommand(args)).toEqual(command);
  });

  it.each([[[]], [["mute-group", "device-form"]], [["a/b/c"]], [["mute-group", "--host", "x"]]])(
    "rejects %j",
    (args) => {
      expect(parseCommand(args)).toEqual({ kind: "invalid" });
    },
  );
});
