import { describe, expect, it } from "bun:test";
import { parseOneSpeakerSettings } from "../../src/actions/one-speaker-settings";

const settings = { device: "X32", groups: { notInUse: 2, inUse: 3 } };

describe("parseOneSpeakerSettings", () => {
  it("accepts a device and two groups", () => {
    expect(parseOneSpeakerSettings(settings)).toEqual({ ok: true, settings });
  });

  it.each([
    ["an empty setting", {}, "device"],
    ["an empty device", { ...settings, device: "" }, "device"],
    ["no groups", { device: "X32" }, "groups"],
    ["group 0", { ...settings, groups: { notInUse: 0, inUse: 3 } }, "notInUse"],
    ["group 7", { ...settings, groups: { notInUse: 2, inUse: 7 } }, "inUse"],
  ])("rejects %s and names the field", (_case, invalid, field) => {
    expect(parseOneSpeakerSettings(invalid)).toMatchObject({
      ok: false,
      error: { kind: "invalid-settings", message: expect.stringContaining(field) },
    });
  });
});
