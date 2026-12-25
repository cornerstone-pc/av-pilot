import {
  createCameraPresets,
  type CameraPresetOptions,
  type CameraProfile,
  type KeyPort,
} from "./camera-presets";

type SavePresetOptions = CameraPresetOptions & { holdLimitMs?: number };

export function createSavePresetKeys({ holdLimitMs = 1000, ...options }: SavePresetOptions) {
  const presets = createCameraPresets("savePreset", options);
  const holds = new Map<string, NodeJS.Timeout>();

  function cancelHold(id: string): boolean {
    clearTimeout(holds.get(id));
    return holds.delete(id);
  }

  return {
    setProfiles: (profiles: CameraProfile[]): void => presets.setProfiles(profiles),
    press(id: string, port: KeyPort, settings: unknown): void {
      cancelHold(id);
      const timer = setTimeout(() => {
        holds.delete(id);
        void presets.run(port, settings);
      }, holdLimitMs);
      holds.set(id, timer);
    },
    release(id: string, port: KeyPort): void {
      if (cancelHold(id)) {
        port.showAlert();
        options.reportFailure({ command: "savePreset", error: { kind: "released-early" } });
      }
    },
    hide(id: string): void {
      cancelHold(id);
    },
  };
}
