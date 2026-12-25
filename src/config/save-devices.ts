import { z } from "zod";
import {
  panelDeviceSchema,
  saveDevicesMessageSchema,
  type SaveDevicesReply,
} from "./device-messages";
import { parseDeviceProfiles } from "./devices";

const storedSettingsSchema = z
  .object({ devices: z.array(z.json()).default([]) })
  .catchall(z.json());

type StoredSettings = z.infer<typeof storedSettingsSchema>;

export type SaveDevicesPort = {
  readSettings: () => Promise<unknown>;
  writeSettings: (settings: StoredSettings) => Promise<void>;
  answer: (reply: SaveDevicesReply) => Promise<void>;
};

async function writeDevices(
  payload: unknown,
  { readSettings, writeSettings }: SaveDevicesPort,
): Promise<SaveDevicesReply> {
  const message = saveDevicesMessageSchema.safeParse(payload);
  if (!message.success) {
    return rejected("The plugin cannot read the message from the panel");
  }
  const stored = storedSettingsSchema.safeParse(await readSettings());
  if (!stored.success) {
    return rejected("The plugin cannot read the saved settings");
  }
  const otherDevices = stored.data.devices.filter(
    (device) => !panelDeviceSchema.safeParse(device).success,
  );
  const result = parseDeviceProfiles({ devices: [...message.data.devices, ...otherDevices] });
  if (!result.ok) {
    return rejected(result.error.summary);
  }
  const panelDevices = result.profiles.slice(0, message.data.devices.length);
  await writeSettings({ ...stored.data, devices: [...panelDevices, ...otherDevices] });
  return { event: "devicesSaved" };
}

function rejected(message: string): SaveDevicesReply {
  return { event: "devicesRejected", message };
}

export async function saveDevices(payload: unknown, port: SaveDevicesPort): Promise<void> {
  await port.answer(await writeDevices(payload, port));
}
