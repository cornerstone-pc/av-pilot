import { z } from "zod";

const defaultPorts = { x32: 10023, ptzoptics: 5678, obs: 4455 } as const;
const supportedProtocol = "visca-tcp";

const listedDeviceSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("x32"),
    name: z.string(),
    host: z.string(),
    port: z.number().default(defaultPorts.x32),
  }),
  z.object({
    kind: z.literal("ptzoptics"),
    name: z.string(),
    host: z.string(),
    port: z.number(),
    protocol: z.string(),
  }),
  z.object({ kind: z.literal("spotify"), name: z.string(), clientId: z.string() }),
  z.object({
    kind: z.literal("obs"),
    name: z.string(),
    host: z.string(),
    port: z.number(),
    password: z.string(),
  }),
]);

const listedSettingsSchema = z.object({ devices: z.array(z.unknown()) });

export const deviceFormSchema = z.object({
  kind: z.enum(["x32", "ptzoptics", "spotify", "obs"]),
  name: z.string(),
  host: z.string(),
  port: z.string(),
  protocol: z.string(),
  clientId: z.string(),
  password: z.string(),
});

export type ListedDevice = z.infer<typeof listedDeviceSchema>;
export type DeviceForm = z.infer<typeof deviceFormSchema>;

export function listDevices(globalSettings: unknown): ListedDevice[] {
  const settings = listedSettingsSchema.safeParse(globalSettings);
  const devices = settings.success ? settings.data.devices : [];
  return devices.flatMap((device) => {
    const listed = listedDeviceSchema.safeParse(device);
    return listed.success ? [listed.data] : [];
  });
}

export function emptyForm(kind: DeviceForm["kind"]): DeviceForm {
  return {
    kind,
    name: "",
    host: "",
    port: kind === "spotify" ? "" : String(defaultPorts[kind]),
    protocol: supportedProtocol,
    clientId: "",
    password: "",
  };
}

export function formOf(device: ListedDevice): DeviceForm {
  const form = emptyForm(device.kind);
  return device.kind === "spotify"
    ? { ...form, ...device }
    : { ...form, ...device, port: String(device.port) };
}

function toDevice({ kind, protocol, clientId, password, ...fields }: DeviceForm): ListedDevice {
  const name = fields.name.trim();
  const address = {
    name,
    host: fields.host.trim(),
    port: Number(fields.port),
  };
  switch (kind) {
    case "x32":
      return { kind, ...address };
    case "ptzoptics":
      return { kind, ...address, protocol };
    case "spotify":
      return { kind, name, clientId: clientId.trim() };
    case "obs":
      return { kind, ...address, password };
  }
}

export function saveForm(
  devices: ListedDevice[],
  form: DeviceForm,
  editedName: string | undefined,
): ListedDevice[] {
  const saved = toDevice(form);
  return editedName === undefined
    ? [...devices, saved]
    : devices.map((device) => (device.name === editedName ? saved : device));
}

export function removeDevice(devices: ListedDevice[], name: string): ListedDevice[] {
  return devices.filter((device) => device.name !== name);
}

export function protocolChoices(savedProtocol: string): string[] {
  return Array.from(new Set([supportedProtocol, savedProtocol]));
}

export function describeDevice(device: ListedDevice): string {
  switch (device.kind) {
    case "x32":
      return `X32, ${device.host}, port ${device.port}`;
    case "ptzoptics":
      return `PTZOptics camera, ${device.host}, port ${device.port}, ${device.protocol}`;
    case "spotify":
      return `Spotify, client id ${device.clientId}`;
    case "obs":
      return `OBS, ${device.host}, port ${device.port}`;
  }
}
