import { describe, expect, it } from "bun:test";
import { parseDeviceProfiles } from "../../src/config/devices";

const camera = {
  kind: "ptzoptics",
  name: "Camera 1",
  host: "192.0.2.10",
  protocol: "visca-tcp",
  port: 5678,
} as const;
const mixerWithoutPort = { kind: "x32", name: "X32", host: "mixer.example" } as const;
const mixer = { ...mixerWithoutPort, port: 10024 };
const spotify = { kind: "spotify", name: "Spotify", clientId: "example-client-id" } as const;
const obs = {
  kind: "obs",
  name: "OBS",
  host: "192.0.2.30",
  port: 4455,
  password: "example-password",
} as const;

function errorMessage(globalSettings: unknown): string {
  const result = parseDeviceProfiles(globalSettings);
  if (result.ok) {
    throw new Error("The parser accepted invalid settings");
  }
  expect(result.error.kind).toBe("invalid-device-profiles");
  return result.error.message;
}

describe("parseDeviceProfiles", () => {
  it("returns a profile of each kind", () => {
    expect(parseDeviceProfiles({ devices: [camera, mixer, spotify, obs] })).toEqual({
      ok: true,
      profiles: [camera, mixer, spotify, obs],
    });
  });

  it("accepts an OBS profile with an empty password", () => {
    expect(parseDeviceProfiles({ devices: [{ ...obs, password: "" }] }).ok).toBe(true);
  });

  it("does not put the password in the error of an OBS profile", () => {
    expect(errorMessage({ devices: [{ ...obs, port: 0 }] })).not.toContain(obs.password);
  });

  it("returns no profiles before the first setup", () => {
    expect(parseDeviceProfiles({})).toEqual({ ok: true, profiles: [] });
  });

  it("uses port 10023 for an X32 without a port", () => {
    expect(parseDeviceProfiles({ devices: [mixerWithoutPort] })).toEqual({
      ok: true,
      profiles: [{ ...mixer, port: 10023 }],
    });
  });

  it.each(["visca-tcp", "visca-udp", "http"])("accepts the camera protocol %s", (protocol) => {
    expect(parseDeviceProfiles({ devices: [{ ...camera, protocol }] }).ok).toBe(true);
  });

  it.each([
    ["an unknown kind", { ...camera, kind: "projector" }, "devices[0].kind"],
    ["an unknown protocol", { ...camera, protocol: "serial" }, "devices[0].protocol"],
    ["a camera without a port", { ...camera, port: undefined }, "devices[0].port"],
    ["a port above 65535", { ...mixer, port: 65536 }, "devices[0].port"],
    ["a port of 0", { ...mixer, port: 0 }, "devices[0].port"],
    ["a URL as the host", { ...mixer, host: "http://192.0.2.10" }, "devices[0].host"],
    ["a blank name", { ...mixer, name: "  " }, "devices[0].name"],
    ["an OBS profile without a password", { ...obs, password: undefined }, "devices[0].password"],
    ["an OBS profile without a port", { ...obs, port: undefined }, "devices[0].port"],
    ["a Spotify profile without a client ID", { ...spotify, clientId: "" }, "devices[0].clientId"],
  ])("rejects %s and names the field", (_case, device, field) => {
    expect(errorMessage({ devices: [device] })).toContain(field);
  });

  it("rejects two devices with the same name", () => {
    expect(errorMessage({ devices: [camera, { ...mixer, name: camera.name }] })).toContain(
      "Each device name must be unique",
    );
  });

  it.each([null, undefined, "devices", { devices: "Camera 1" }])("rejects %p", (globalSettings) => {
    expect(parseDeviceProfiles(globalSettings).ok).toBe(false);
  });
});
