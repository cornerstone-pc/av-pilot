import type { z } from "zod";
import type { createPtzOpticsClient, ptzopticsProfileSchema } from "../devices/ptzoptics";
import type { CameraPresetSettings } from "./camera-preset-settings";

export type CameraProfile = z.infer<typeof ptzopticsProfileSchema>;
export type CameraClients = ReturnType<typeof createCameraClients>;
export type PresetCommand = "recallPreset" | "savePreset";

type CameraClient = ReturnType<typeof createPtzOpticsClient>;
type CommandResult = Awaited<ReturnType<CameraClient[PresetCommand]>>;

type SendResult =
  | CommandResult
  | {
      ok: false;
      error:
        | { kind: "unknown-device" }
        | { kind: "unsupported-protocol"; protocol: CameraProfile["protocol"] };
    };

export type SendError = Extract<SendResult, { ok: false }>["error"];

export function createCameraClients(
  openClient: (address: { host: string; port: number }) => CameraClient,
) {
  let profiles: CameraProfile[] = [];
  const lastCommands = new Map<string, { preset: number; isDone: boolean }>();

  return {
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
    async send(
      command: PresetCommand,
      { device, preset }: CameraPresetSettings,
    ): Promise<SendResult> {
      const profile = profiles.find(({ name }) => name === device);
      if (profile === undefined) {
        return { ok: false, error: { kind: "unknown-device" } };
      }
      const { host, port, protocol } = profile;
      if (protocol !== "visca-tcp") {
        return { ok: false, error: { kind: "unsupported-protocol", protocol } };
      }
      const lastCommand = { preset, isDone: false };
      lastCommands.set(device, lastCommand);
      const result = await openClient({ host, port })[command](preset);
      lastCommand.isDone = result.ok;
      return result;
    },
    lastPreset(device: string): number | undefined {
      const lastCommand = lastCommands.get(device);
      return lastCommand?.isDone ? lastCommand.preset : undefined;
    },
  };
}
