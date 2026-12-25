import { z } from "zod";
import { deviceName } from "../devices/profile-fields";

const listedDevicesSchema = z.object({
  devices: z.array(z.object({ kind: z.string(), name: deviceName })),
});

type DeviceOption = { value: string; label: string; isDisabled: boolean };

export function deviceOptions(globalSettings: unknown, savedDevice: string): DeviceOption[] {
  const result = listedDevicesSchema.safeParse(globalSettings);
  const devices = result.success ? result.data.devices : [];
  const names = devices.filter(({ kind }) => kind === "x32").map(({ name }) => name);
  if (names.length === 0) {
    return [{ value: savedDevice, label: "No X32 device profile", isDisabled: true }];
  }
  const options = names.map((name) => ({ value: name, label: name, isDisabled: false }));
  if (names.includes(savedDevice)) {
    return options;
  }
  const label = savedDevice === "" ? "Select a device" : `${savedDevice} (no device profile)`;
  return [{ value: savedDevice, label, isDisabled: true }, ...options];
}
