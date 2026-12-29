import type { X32Client, X32Clients } from "../actions/x32-clients";
import type { createObsClient } from "../devices/obs";
import type { createPtzOpticsClient } from "../devices/ptzoptics";
import type { ConnectionTestedMessage, TestConnectionRequest } from "./device-messages";
import type { DeviceProfile } from "./devices";

type CameraClient = ReturnType<typeof createPtzOpticsClient>;
type CameraProfile = Extract<DeviceProfile, { kind: "ptzoptics" }>;
type ObsClient = ReturnType<typeof createObsClient>;
type ObsProfile = Extract<DeviceProfile, { kind: "obs" }>;
type TestedProfile = Exclude<DeviceProfile, { kind: "spotify" }>;

type CameraResult = Awaited<ReturnType<CameraClient["testConnection"]>>;
type MixerResult = Awaited<ReturnType<X32Client["query"]>>;
type ObsResult = Awaited<ReturnType<ObsClient["testConnection"]>>;

type ConnectionError =
  | Extract<CameraResult | MixerResult | ObsResult, { ok: false }>["error"]
  | { kind: "unsupported-protocol"; protocol: CameraProfile["protocol"] };

type ConnectionResult = { ok: true; model?: string } | { ok: false; error: ConnectionError };

type ConnectionTestOptions = {
  profiles: DeviceProfile[];
  x32Clients: Pick<X32Clients, "get">;
  openCamera: (address: { host: string; port: number }) => CameraClient;
  openObs: (address: { host: string; port: number; password: string }) => ObsClient;
};

const obsServerSettings = "Tools, then WebSocket Server Settings";

function describeNoAnswer(kind: TestedProfile["kind"]): string {
  switch (kind) {
    case "x32":
      return "Check the address, the cable, and that the PC is on the network of the mixer.";
    case "ptzoptics":
      return "Check the address and the network.";
    case "obs":
      return "Check the address and that OBS runs.";
  }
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
  if (error.kind === "wrong-password") {
    return `OBS refused the password. Check the password in OBS: ${obsServerSettings}.`;
  }
  const cause = causeOf(error);
  if (kind === "obs" && cause === "close code 1006") {
    return `No OBS WebSocket server at ${host} port ${port}. Start OBS, and turn on the server: ${obsServerSettings}.`;
  }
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

async function testObs(
  { host, port, password }: ObsProfile,
  openObs: ConnectionTestOptions["openObs"],
): Promise<ConnectionResult> {
  const result = await openObs({ host, port, password }).testConnection();
  if (!result.ok) {
    return result;
  }
  const { obsStudioVersion } = result.value;
  return {
    ok: true,
    model: obsStudioVersion === undefined ? undefined : `OBS ${obsStudioVersion}`,
  };
}

export async function testConnection(
  { device }: TestConnectionRequest,
  { profiles, x32Clients, openCamera, openObs }: ConnectionTestOptions,
): Promise<ConnectionTestedMessage> {
  const profile = profiles.find(({ name }) => name === device);
  const mixer = x32Clients.get(device);
  if (profile?.kind === "x32" && mixer !== undefined) {
    return reply(profile, await testMixer(mixer));
  }
  if (profile?.kind === "ptzoptics") {
    return reply(profile, await testCamera(profile, openCamera));
  }
  if (profile?.kind === "obs") {
    return reply(profile, await testObs(profile, openObs));
  }
  return {
    event: "connectionTested",
    device,
    ok: false,
    message: `The plugin has no mixer, camera, or OBS with the name ${device}. Save the device again.`,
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
