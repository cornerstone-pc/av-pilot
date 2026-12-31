import { describe, expect, it } from "bun:test";
import { createOneSpeaker } from "../../src/config/one-speaker";
import { saveDevices } from "../../src/config/save-devices";
import { resolveDeviceName } from "../../src/devices/device-name";
import { openSettings } from "../fakes/settings";

const mixer = { kind: "x32", name: "X32", host: "192.0.2.20", port: 10023 } as const;
const groups = { notInUse: 2, inUse: 3 };
const otherGroups = { notInUse: 4, inUse: 1 };

function open(initial: unknown = {}, names = ["X32", "Monitor X32"]) {
  const stored = openSettings(initial);
  const nameOf = (device: string): string => resolveDeviceName(device, names);
  return { ...stored, oneSpeaker: createOneSpeaker(stored.withSettings, nameOf) };
}

describe("createOneSpeaker", () => {
  it("stores the groups of the device and keeps the other settings", async () => {
    const { oneSpeaker, settings } = open({ devices: [mixer], theme: "dark" });

    expect(await oneSpeaker.read("X32")).toBeUndefined();
    await oneSpeaker.toggle("X32", groups);

    expect(await oneSpeaker.read("X32")).toEqual(groups);
    expect(await oneSpeaker.read("Monitor X32")).toBeUndefined();
    expect(settings()).toEqual({ devices: [mixer], theme: "dark", oneSpeaker: { X32: groups } });
  });

  it("turns off only the switch of the device", async () => {
    const { oneSpeaker, settings } = open({
      oneSpeaker: { X32: groups, "Monitor X32": otherGroups },
    });
    await oneSpeaker.toggle("X32", groups);

    expect(settings()).toEqual({ devices: [], oneSpeaker: { "Monitor X32": otherGroups } });
  });

  it("turns the switch on, then off, when two presses start together", async () => {
    const { oneSpeaker } = open();
    await Promise.all([oneSpeaker.toggle("X32", groups), oneSpeaker.toggle("X32", groups)]);

    expect(await oneSpeaker.read("X32")).toBeUndefined();
  });

  it("keeps the switch when the only device gets another name", async () => {
    const { oneSpeaker, settings } = open({ oneSpeaker: { "Booth X32": groups } }, ["X32"]);

    expect(await oneSpeaker.read("X32")).toEqual(groups);
    await oneSpeaker.toggle("X32", groups);
    expect(settings()).toEqual({ devices: [], oneSpeaker: {} });
  });

  it("changes the groups of a switch that is on", async () => {
    const { oneSpeaker } = open({ oneSpeaker: { X32: groups } });
    await oneSpeaker.changeGroups("X32", otherGroups);

    expect(await oneSpeaker.read("X32")).toEqual(otherGroups);
  });

  it("writes nothing when the groups of a switch that is off change", async () => {
    const { oneSpeaker, writeCount } = open();
    await oneSpeaker.changeGroups("X32", otherGroups);

    expect(writeCount()).toBe(0);
  });

  it("stays on after a save of the devices", async () => {
    const { oneSpeaker, withSettings } = open({ devices: [mixer], oneSpeaker: { X32: groups } });
    await withSettings((port) =>
      saveDevices({ event: "saveDevices", devices: [mixer] }, { ...port, answer: async () => {} }),
    );

    expect(await oneSpeaker.read("X32")).toEqual(groups);
  });
});
