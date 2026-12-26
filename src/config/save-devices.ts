import {
  panelDeviceSchema,
  saveDevicesMessageSchema,
  type SaveDevicesReply,
} from "./device-messages";
import { parseDeviceProfiles } from "./devices";
import { keepTokens } from "./spotify-tokens";
import { storedSettingsSchema, type SettingsPort } from "./stored-settings";

export type SaveDevicesPort = SettingsPort & {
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
  const settings = { ...stored.data, devices: [...panelDevices, ...otherDevices] };
  if (settings.spotifyTokens !== undefined) {
    const spotifyProfiles = result.profiles.filter((profile) => profile.kind === "spotify");
    settings.spotifyTokens = keepTokens(stored.data, spotifyProfiles);
  }
  await writeSettings(settings);
  return { event: "devicesSaved" };
}

function rejected(message: string): SaveDevicesReply {
  return { event: "devicesRejected", message };
}

export async function saveDevices(payload: unknown, port: SaveDevicesPort): Promise<void> {
  await port.answer(await writeDevices(payload, port));
}
