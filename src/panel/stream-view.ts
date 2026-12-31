import { parseStreamViewSettings } from "../actions/stream-view-settings";
import { saveDevicesReplySchema } from "../config/device-messages";
import { obsScenesMessageSchema, type ObsScenesRequest } from "../config/obs-messages";
import { find } from "./find-element";
import { connectKeyPanel } from "./key-panel";
import { parseCoverSeconds } from "./cover-seconds-field";
import { parsePreset } from "./preset-field";
import { coverSceneOptions, requiredSceneOptions } from "./scene-options";
import { showOptions } from "./show-options";
import { pluginMessageSchema } from "./stream-deck-messages";

const obsSelect = find(document, "#device", HTMLSelectElement);
const obsErrorLine = find(document, "#obs-error", HTMLElement);
const sceneSelect = find(document, "#scene", HTMLSelectElement);
const sceneErrorLine = find(document, "#scene-error", HTMLElement);
const cameraSelect = find(document, "#camera", HTMLSelectElement);
const presetInput = find(document, "#preset", HTMLInputElement);
const presetErrorLine = find(document, "#preset-error", HTMLElement);
const coverSceneSelect = find(document, "#cover-scene", HTMLSelectElement);
const coverSecondsInput = find(document, "#cover-seconds", HTMLInputElement);
const coverSecondsErrorLine = find(document, "#cover-seconds-error", HTMLElement);

function showScenes(scenes: string[] | undefined, scene: string, coverScene: string): void {
  showOptions(sceneSelect, requiredSceneOptions(scenes, scene), scene);
  showOptions(coverSceneSelect, coverSceneOptions(scenes, coverScene), coverScene);
}

showScenes(undefined, "", "");

connectKeyPanel({
  deviceKind: "obs",
  optionalDevice: {
    select: cameraSelect,
    deviceKind: "ptzoptics",
    emptyLabel: "No camera",
    savedDevice(settings) {
      const saved = parseStreamViewSettings(settings);
      return saved.ok ? (saved.settings.camera ?? "") : "";
    },
  },
  fields: [sceneSelect, presetInput, coverSceneSelect, coverSecondsInput],
  connectFields(socket, sender) {
    let requestedDevice = "";

    function requestScenes(): void {
      if (obsSelect.value === "") {
        return;
      }
      requestedDevice = obsSelect.value;
      const payload: ObsScenesRequest = { event: "readObsScenes", device: requestedDevice };
      socket.send(JSON.stringify({ event: "sendToPlugin", ...sender, payload }));
    }

    obsSelect.addEventListener("change", () => {
      obsErrorLine.textContent = "";
      showScenes(undefined, sceneSelect.value, coverSceneSelect.value);
      requestScenes();
    });
    socket.addEventListener("open", requestScenes);
    socket.addEventListener("message", ({ data }) => {
      const message = pluginMessageSchema.safeParse(JSON.parse(data));
      if (!message.success) {
        return;
      }
      const { payload } = message.data;
      const saveReply = saveDevicesReplySchema.safeParse(payload);
      if (saveReply.success && saveReply.data.event === "devicesSaved") {
        requestScenes();
      }
      const reply = obsScenesMessageSchema.safeParse(payload);
      if (reply.success && reply.data.device === requestedDevice) {
        obsErrorLine.textContent = reply.data.ok ? "" : reply.data.message;
        const scenes = reply.data.ok ? reply.data.scenes : undefined;
        showScenes(scenes, sceneSelect.value, coverSceneSelect.value);
      }
    });
  },
  showKey({ settings }) {
    const saved = parseStreamViewSettings(settings);
    if (!saved.ok) {
      return "";
    }
    const { device, scene, camera, preset, coverScene = "", coverSeconds } = saved.settings;
    showScenes(undefined, scene, coverScene);
    presetInput.disabled = camera === undefined;
    presetInput.value = preset === undefined ? "" : String(preset);
    coverSecondsInput.value = String(coverSeconds);
    return device;
  },
  readSettings(device) {
    const scene = sceneSelect.value;
    const hasCamera = cameraSelect.value !== "";
    const preset = hasCamera ? parsePreset(presetInput.value) : undefined;
    const coverSeconds = parseCoverSeconds(coverSecondsInput.value);
    const isPresetMissing = hasCamera && preset === undefined;
    presetInput.disabled = !hasCamera;
    sceneErrorLine.textContent = scene === "" ? "Pick a scene." : "";
    presetErrorLine.textContent = isPresetMissing
      ? "Type a whole number from 0 to 89 for the preset."
      : "";
    coverSecondsErrorLine.textContent =
      coverSeconds === undefined ? "Type a max cover time from 0 to 10 seconds." : "";
    return device === "" || scene === "" || isPresetMissing || coverSeconds === undefined
      ? undefined
      : {
          device,
          scene,
          camera: cameraSelect.value || undefined,
          preset,
          coverScene: coverSceneSelect.value || undefined,
          coverSeconds,
        };
  },
});
