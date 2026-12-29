import type { CameraClients, PresetCommand, SendError } from "./camera-clients";
import { parseCameraPresetSettings, type CameraPresetSettings } from "./camera-preset-settings";
import type { InvalidSettings } from "./parse-settings";

export type KeyPort = { showOk: () => void; showAlert: () => void };

type PresetError = InvalidSettings | SendError | { kind: "released-early" };

export type PresetFailure = {
  command: PresetCommand;
  error: PresetError;
  settings?: CameraPresetSettings;
};

export type CameraPresetOptions = {
  cameras: Pick<CameraClients, "send">;
  reportFailure: (failure: PresetFailure) => void;
};

export function createCameraPresets(
  command: PresetCommand,
  { cameras, reportFailure }: CameraPresetOptions,
) {
  return {
    async run(port: KeyPort, settings: unknown): Promise<void> {
      const parsed = parseCameraPresetSettings(settings);
      const result = parsed.ok ? await cameras.send(command, parsed.settings) : parsed;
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
