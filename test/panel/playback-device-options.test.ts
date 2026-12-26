import { describe, expect, it } from "bun:test";
import { playbackDeviceOptions } from "../../src/panel/playback-device-options";

const boothMac = { id: "booth-mac", name: "Booth Mac" };
const activeDevice = { value: "", label: "Active device" };
const boothMacOption = { value: "booth-mac", label: "Booth Mac" };

describe("playbackDeviceOptions", () => {
  it.each(["", "booth-mac"])("lists the active device first with %j saved", (savedId) => {
    expect(playbackDeviceOptions([boothMac], savedId)).toEqual([activeDevice, boothMacOption]);
  });

  it("offers only the active device when Spotify reports none", () => {
    expect(playbackDeviceOptions([], "")).toEqual([activeDevice]);
  });

  it("keeps a saved device that Spotify does not report", () => {
    expect(playbackDeviceOptions([boothMac], "lobby-mac")).toEqual([
      activeDevice,
      boothMacOption,
      { value: "lobby-mac", label: "lobby-mac (not reported by Spotify)" },
    ]);
  });
});
