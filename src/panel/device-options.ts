import { z } from "zod";
import { resolveDeviceName } from "../devices/device-name";
import { deviceName } from "../devices/profile-fields";

const listedDevicesSchema = z.object({
  devices: z.array(z.object({ kind: z.string(), name: deviceName })),
});

export type DeviceKind = "x32" | "ptzoptics" | "spotify" | "obs";
type DeviceOption = { value: string; label: string; isDisabled: boolean };

const kindNames = { x32: "X32", ptzoptics: "PTZOptics", spotify: "Spotify", obs: "OBS" } as const;

function deviceNames(globalSettings: unknown, deviceKind: DeviceKind): string[] {
  const result = listedDevicesSchema.safeParse(globalSettings);
  const devices = result.success ? result.data.devices : [];
  return devices.filter(({ kind }) => kind === deviceKind).map(({ name }) => name);
}

export function selectedDevice(
  globalSettings: unknown,
  savedDevice: string,
  deviceKind: DeviceKind,
): string {
  return resolveDeviceName(savedDevice, deviceNames(globalSettings, deviceKind));
}

export function deviceOptions(
  globalSettings: unknown,
  savedDevice: string,
  deviceKind: DeviceKind,
): DeviceOption[] {
  const names = deviceNames(globalSettings, deviceKind);
  if (names.length === 0) {
    return [
      { value: savedDevice, label: `No ${kindNames[deviceKind]} device profile`, isDisabled: true },
    ];
  }
  const options = names.map((name) => ({ value: name, label: name, isDisabled: false }));
  if (names.includes(resolveDeviceName(savedDevice, names))) {
    return options;
  }
  const label = savedDevice === "" ? "Select a device" : `${savedDevice} (no device profile)`;
  return [{ value: savedDevice, label, isDisabled: true }, ...options];
}

export function optionalDeviceOptions(
  globalSettings: unknown,
  savedDevice: string,
  { deviceKind, emptyLabel }: { deviceKind: DeviceKind; emptyLabel: string },
): DeviceOption[] {
  const options = deviceOptions(globalSettings, savedDevice, deviceKind);
  return [
    { value: "", label: emptyLabel, isDisabled: false },
    ...options.filter(({ value }) => value !== ""),
  ];
}
