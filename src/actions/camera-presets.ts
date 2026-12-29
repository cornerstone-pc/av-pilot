import type { z } from "zod";
import type { createPtzOpticsClient, ptzopticsProfileSchema } from "../devices/ptzoptics";
import { parseCameraPresetSettings, type CameraPresetSettings } from "./camera-preset-settings";
import type { InvalidSettings } from "./parse-settings";

export type CameraProfile = z.infer<typeof ptzopticsProfileSchema>;
type OpenCameraClient = (address: { host: string; port: number }) => CameraClient;
export type KeyPort = { showOk: () => void; showAlert: () => void };

type CameraClient = ReturnType<typeof createPtzOpticsClient>;
type PresetCommand = "recallPreset" | "savePreset";
type CommandResult = Awaited<ReturnType<CameraClient[PresetCommand]>>;

type PresetError =
  | InvalidSettings
  | Extract<CommandResult, { ok: false }>["error"]
  | { kind: "unknown-device" }
  | { kind: "unsupported-protocol"; protocol: CameraProfile["protocol"] }
  | { kind: "released-early" };

type PresetResult = { ok: true } | { ok: false; error: PresetError };

export type PresetFailure = {
  command: PresetCommand;
  error: PresetError;
  settings?: CameraPresetSettings;
};

export type CameraPresetOptions = {
  openClient: OpenCameraClient;
  reportFailure: (failure: PresetFailure) => void;
};

export function createCameraPresets(
  command: PresetCommand,
  { openClient, reportFailure }: CameraPresetOptions,
) {
  let profiles: CameraProfile[] = [];

  async function send({ device, preset }: CameraPresetSettings): Promise<PresetResult> {
    const profile = profiles.find(({ name }) => name === device);
    if (profile === undefined) {
      return { ok: false, error: { kind: "unknown-device" } };
    }
    const { host, port, protocol } = profile;
    if (protocol !== "visca-tcp") {
      return { ok: false, error: { kind: "unsupported-protocol", protocol } };
    }
    return await openClient({ host, port })[command](preset);
  }

  return {
    setProfiles(nextProfiles: CameraProfile[]): void {
      profiles = nextProfiles;
    },
    async run(port: KeyPort, settings: unknown): Promise<void> {
      const parsed = parseCameraPresetSettings(settings);
      const result = parsed.ok ? await send(parsed.settings) : parsed;
      if (result.ok) {
        port.showOk();
        return;
      }
      port.showAlert();
      reportFailure({
        command,
        error: result.error,
        settings: parsed.ok ? parsed.settings : undefined,
      });
    },
  };
}
