import type { X32Client, X32Clients } from "../actions/x32-clients";
import type { createPtzOpticsClient } from "../devices/ptzoptics";
import type { ConnectionTestedMessage, TestConnectionRequest } from "./device-messages";
import type { DeviceProfile } from "./devices";

type CameraClient = ReturnType<typeof createPtzOpticsClient>;
type CameraProfile = Extract<DeviceProfile, { kind: "ptzoptics" }>;
type TestedProfile = Exclude<DeviceProfile, { kind: "spotify" }>;

type CameraResult = Awaited<ReturnType<CameraClient["testConnection"]>>;
type MixerResult = Awaited<ReturnType<X32Client["query"]>>;

type ConnectionError =
  | Extract<CameraResult | MixerResult, { ok: false }>["error"]
  | { kind: "unsupported-protocol"; protocol: CameraProfile["protocol"] };

type ConnectionResult = { ok: true; model?: string } | { ok: false; error: ConnectionError };

type ConnectionTestOptions = {
  profiles: DeviceProfile[];
  x32Clients: Pick<X32Clients, "get">;
  openCamera: (address: { host: string; port: number }) => CameraClient;
};

function describeNoAnswer(kind: TestedProfile["kind"]): string {
  return kind === "x32"
    ? "Check the address, the cable, and that the PC is on the network of the mixer."
    : "Check the address and the network.";
}

function causeOf(error: ConnectionError): string {
  if (error.kind === "connection-failed") {
    return error.reason;
  }
  return error.kind === "send-failed" ? error.message : error.kind;
}

export function describeConnection(
  { kind, host, port }: Pick<TestedProfile, "kind" | "host" | "port">,
  result: ConnectionResult,
): string {
  if (result.ok) {
    const model = result.model === undefined ? "" : `: ${result.model}`;
    return `Connected to ${host} port ${port}${model}.`;
  }
  const { error } = result;
  if (error.kind === "timeout") {
    return `No answer from ${host} port ${port}. ${describeNoAnswer(kind)}`;
  }
  if (error.kind === "unsupported-protocol") {
    return `The plugin does not support the protocol ${error.protocol}. Choose Edit, then the protocol visca-tcp.`;
  }
  const cause = causeOf(error);
  return cause === "ECONNREFUSED"
    ? `${host} refused the connection on port ${port}. Check the VISCA TCP port of the camera.`
    : `The connection to ${host} port ${port} failed: ${cause}. Check the address and the network.`;
}

async function testMixer(client: X32Client): Promise<ConnectionResult> {
  const result = await client.query("/info");
  if (!result.ok) {
    return result;
  }
  const model = result.args[2];
  return { ok: true, model: model?.type === "s" ? model.value : undefined };
}

async function testCamera(
  { host, port, protocol }: CameraProfile,
  openCamera: ConnectionTestOptions["openCamera"],
): Promise<ConnectionResult> {
  return protocol === "visca-tcp"
    ? await openCamera({ host, port }).testConnection()
    : { ok: false, error: { kind: "unsupported-protocol", protocol } };
}

export async function testConnection(
  { device }: TestConnectionRequest,
  { profiles, x32Clients, openCamera }: ConnectionTestOptions,
): Promise<ConnectionTestedMessage> {
  const profile = profiles.find(({ name }) => name === device);
  const mixer = x32Clients.get(device);
  if (profile?.kind === "x32" && mixer !== undefined) {
    return reply(profile, await testMixer(mixer));
  }
  if (profile?.kind === "ptzoptics") {
    return reply(profile, await testCamera(profile, openCamera));
  }
  return {
    event: "connectionTested",
    device,
    ok: false,
    message: `The plugin has no mixer or camera with the name ${device}. Save the device again.`,
  };
}

function reply(profile: TestedProfile, result: ConnectionResult): ConnectionTestedMessage {
  return {
    event: "connectionTested",
    device: profile.name,
    ok: result.ok,
    message: describeConnection(profile, result),
  };
}
