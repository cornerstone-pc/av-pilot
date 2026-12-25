import { z } from "zod";

const defaultPorts = { x32: 10023, ptzoptics: 5678 } as const;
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
]);

const listedSettingsSchema = z.object({ devices: z.array(z.unknown()) });

export const deviceFormSchema = z.object({
  kind: z.enum(["x32", "ptzoptics"]),
  name: z.string(),
  host: z.string(),
  port: z.string(),
  protocol: z.string(),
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
    port: String(defaultPorts[kind]),
    protocol: supportedProtocol,
  };
}

export function formOf(device: ListedDevice): DeviceForm {
  return { ...emptyForm(device.kind), ...device, port: String(device.port) };
}

function toDevice({ kind, protocol, ...fields }: DeviceForm): ListedDevice {
  const address = {
    name: fields.name.trim(),
    host: fields.host.trim(),
    port: Number(fields.port),
  };
  switch (kind) {
    case "x32":
      return { kind, ...address };
    case "ptzoptics":
      return { kind, ...address, protocol };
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
  const address = `${device.host}, port ${device.port}`;
  switch (device.kind) {
    case "x32":
      return `X32, ${address}`;
    case "ptzoptics":
      return `PTZOptics camera, ${address}, ${device.protocol}`;
  }
}
