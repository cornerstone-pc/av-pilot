import { describe, expect, it } from "bun:test";
import { parseDeviceProfiles } from "../../src/config/devices";
import {
  describeDevice,
  emptyForm,
  formOf,
  listDevices,
  protocolChoices,
  removeDevice,
  saveForm,
  type DeviceForm,
  type ListedDevice,
} from "../../src/panel/device-form";

const mixer = { kind: "x32", name: "X32", host: "192.0.2.20", port: 10023 } as const;
const camera = {
  kind: "ptzoptics",
  name: "Camera 1",
  host: "192.0.2.10",
  port: 5678,
  protocol: "visca-tcp",
} as const;
const spotify = { kind: "spotify", name: "Spotify", clientId: "example-client-id" } as const;
const obs = {
  kind: "obs",
  name: "OBS",
  host: "192.0.2.30",
  port: 4455,
  password: " example password ",
} as const;
const mixerForm: DeviceForm = {
  kind: "x32",
  name: "X32",
  host: "192.0.2.20",
  port: "10023",
  protocol: "visca-tcp",
  clientId: "",
  password: "",
};
const cameraForm: DeviceForm = {
  kind: "ptzoptics",
  name: "Camera 1",
  host: "192.0.2.10",
  port: "5678",
  protocol: "visca-tcp",
  clientId: "",
  password: "",
};
const spotifyForm: DeviceForm = {
  kind: "spotify",
  name: "Spotify",
  host: "",
  port: "",
  protocol: "visca-tcp",
  clientId: "example-client-id",
  password: "",
};
const obsForm: DeviceForm = {
  kind: "obs",
  name: "OBS",
  host: "192.0.2.30",
  port: "4455",
  protocol: "visca-tcp",
  clientId: "",
  password: " example password ",
};

describe("listDevices", () => {
  it.each<[string, unknown, ListedDevice[]]>([
    ["each profile", { devices: [spotify, mixer, camera, obs] }, [spotify, mixer, camera, obs]],
    [
      "an X32 without a port",
      { devices: [{ kind: "x32", name: "X32", host: "192.0.2.20" }] },
      [mixer],
    ],
    ["no devices before the first setup", {}, []],
    ["no devices from invalid settings", { devices: "X32" }, []],
  ])("lists %s", (_case, globalSettings, devices) => {
    expect(listDevices(globalSettings)).toEqual(devices);
  });
});

describe("emptyForm", () => {
  it.each<[DeviceForm["kind"], string]>([
    ["x32", "10023"],
    ["ptzoptics", "5678"],
    ["spotify", ""],
    ["obs", "4455"],
  ])("starts a form for %s with port %s", (kind, port) => {
    expect(emptyForm(kind)).toEqual({
      kind,
      name: "",
      host: "",
      port,
      protocol: "visca-tcp",
      clientId: "",
      password: "",
    });
  });

  it("uses the X32 port of the device schema", () => {
    const { port } = emptyForm("x32");

    expect(
      parseDeviceProfiles({ devices: [{ kind: "x32", name: "X32", host: "192.0.2.20" }] }),
    ).toMatchObject({ ok: true, profiles: [{ port: Number(port) }] });
  });
});

describe("formOf", () => {
  it.each<[ListedDevice, DeviceForm]>([
    [mixer, mixerForm],
    [camera, cameraForm],
    [spotify, spotifyForm],
    [obs, obsForm],
    [
      { ...camera, protocol: "http", port: 80 },
      { ...cameraForm, protocol: "http", port: "80" },
    ],
  ])("fills the form from %j", (device, form) => {
    expect(formOf(device)).toEqual(form);
  });
});

describe("saveForm", () => {
  it.each<[string, ListedDevice[], DeviceForm, string | undefined, ListedDevice[]]>([
    ["adds the first X32", [], mixerForm, undefined, [mixer]],
    ["adds a camera after the X32", [mixer], cameraForm, undefined, [mixer, camera]],
    [
      "adds a Spotify device without the space around its fields",
      [mixer],
      { ...spotifyForm, name: " Spotify ", clientId: " example-client-id " },
      undefined,
      [mixer, spotify],
    ],
    [
      "adds an OBS device and keeps each character of its password",
      [mixer],
      { ...obsForm, name: " OBS ", host: " 192.0.2.30 " },
      undefined,
      [mixer, obs],
    ],
    [
      "keeps the password of the OBS device after an edit of the X32",
      [mixer, obs],
      { ...mixerForm, port: "10024" },
      "X32",
      [{ ...mixer, port: 10024 }, obs],
    ],
    [
      "removes the space around the name and the host",
      [],
      { ...mixerForm, name: " X32 ", host: " 192.0.2.20 " },
      undefined,
      [mixer],
    ],
    [
      "edits a device in its place",
      [mixer, camera],
      { ...mixerForm, name: "Main X32", port: "10024" },
      "X32",
      [{ ...mixer, name: "Main X32", port: 10024 }, camera],
    ],
    [
      "changes the kind of a device",
      [mixer],
      { ...cameraForm, name: "X32" },
      "X32",
      [{ ...camera, name: "X32" }],
    ],
    [
      "leaves a duplicate name for the plugin to reject",
      [mixer],
      mixerForm,
      undefined,
      [mixer, mixer],
    ],
    [
      "leaves an empty port for the plugin to reject",
      [],
      { ...mixerForm, port: "" },
      undefined,
      [{ ...mixer, port: 0 }],
    ],
  ])("%s", (_case, devices, form, editedName, saved) => {
    expect(saveForm(devices, form, editedName)).toEqual(saved);
  });
});

describe("removeDevice", () => {
  it.each<[string, ListedDevice[]]>([
    ["X32", [camera]],
    ["Camera 1", [mixer]],
    ["Unknown", [mixer, camera]],
  ])("removes %s", (name, devices) => {
    expect(removeDevice([mixer, camera], name)).toEqual(devices);
  });
});

describe("protocolChoices", () => {
  it.each([
    ["visca-tcp", ["visca-tcp"]],
    ["visca-udp", ["visca-tcp", "visca-udp"]],
  ])("offers the supported protocol and the saved protocol %s", (saved, choices) => {
    expect(protocolChoices(saved)).toEqual(choices);
  });
});

describe("describeDevice", () => {
  it.each<[ListedDevice, string]>([
    [mixer, "X32, 192.0.2.20, port 10023"],
    [camera, "PTZOptics camera, 192.0.2.10, port 5678, visca-tcp"],
    [spotify, "Spotify, client id example-client-id"],
    [obs, "OBS, 192.0.2.30, port 4455"],
  ])("describes %j", (device, text) => {
    expect(describeDevice(device)).toBe(text);
  });
});
