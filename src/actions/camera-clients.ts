import type { z } from "zod";
import { resolveDeviceName } from "../devices/device-name";
import type { createPtzOpticsClient, ptzopticsProfileSchema } from "../devices/ptzoptics";
import type { CameraPresetSettings } from "./camera-preset-settings";

export type CameraProfile = z.infer<typeof ptzopticsProfileSchema>;
export type CameraClients = ReturnType<typeof createCameraClients>;
export type PresetCommand = "recallPreset" | "savePreset";

type CameraClient = ReturnType<typeof createPtzOpticsClient>;
type CommandResult = Awaited<ReturnType<CameraClient[PresetCommand]>>;

type MoveResult = Awaited<ReturnType<CameraClient["recallPresetUntilStop"]>>;

type ProfileFailure = {
  ok: false;
  error:
    | { kind: "unknown-device" }
    | { kind: "unsupported-protocol"; protocol: CameraProfile["protocol"] };
};

export type SendError = Extract<CommandResult | ProfileFailure, { ok: false }>["error"];
export type MoveEnd = Awaited<Extract<MoveResult, { ok: true }>["moveEnd"]>;

export function createCameraClients(
  openClient: (address: { host: string; port: number }) => CameraClient,
) {
  let profiles: CameraProfile[] = [];
  const lastCommands = new Map<string, { preset: number; isDone: boolean }>();

  function nameOf(device: string): string {
    const names = profiles.map(({ name }) => name);
    return resolveDeviceName(device, names);
  }

  async function run<Result extends CommandResult | MoveResult>(
    { device, preset }: CameraPresetSettings,
    sendTo: (client: CameraClient) => Promise<Result>,
  ): Promise<Result | ProfileFailure> {
    const cameraName = nameOf(device);
    const profile = profiles.find(({ name }) => name === cameraName);
    if (profile === undefined) {
      return { ok: false, error: { kind: "unknown-device" } };
    }
    const { host, port, protocol } = profile;
    if (protocol !== "visca-tcp") {
      return { ok: false, error: { kind: "unsupported-protocol", protocol } };
    }
    const lastCommand = { preset, isDone: false };
    lastCommands.set(cameraName, lastCommand);
    const result = await sendTo(openClient({ host, port }));
    lastCommand.isDone = result.ok;
    return result;
  }

  return {
    nameOf,
    setProfiles(nextProfiles: CameraProfile[]): void {
      for (const { name, host, port } of profiles) {
        const isKept = nextProfiles.some(
          (next) => next.name === name && next.host === host && next.port === port,
        );
        if (!isKept) {
          lastCommands.delete(name);
        }
      }
      profiles = nextProfiles;
    },
    send: (
      command: PresetCommand,
      settings: CameraPresetSettings,
    ): Promise<CommandResult | ProfileFailure> =>
      run(settings, (client) => client[command](settings.preset)),
    startMove: (
      settings: CameraPresetSettings,
      limitMs: number,
    ): Promise<MoveResult | ProfileFailure> =>
      run(settings, (client) => client.recallPresetUntilStop(settings.preset, limitMs)),
    lastPreset(device: string): number | undefined {
      const lastCommand = lastCommands.get(device);
      return lastCommand?.isDone ? lastCommand.preset : undefined;
    },
  };
}
