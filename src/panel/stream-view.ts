import { parseStreamViewSettings } from "../actions/stream-view-settings";
import { saveDevicesReplySchema } from "../config/device-messages";
import { obsScenesMessageSchema, type ObsScenesRequest } from "../config/obs-messages";
import { find } from "./find-element";
import { connectKeyPanel } from "./key-panel";
import { parseMoveSeconds } from "./move-seconds-field";
import { parsePreset } from "./preset-field";
import { moveSceneOptions, requiredSceneOptions } from "./scene-options";
import { showOptions } from "./show-options";
import { pluginMessageSchema } from "./stream-deck-messages";

const obsSelect = find(document, "#device", HTMLSelectElement);
const obsErrorLine = find(document, "#obs-error", HTMLElement);
const sceneSelect = find(document, "#scene", HTMLSelectElement);
const sceneErrorLine = find(document, "#scene-error", HTMLElement);
const cameraSelect = find(document, "#camera", HTMLSelectElement);
const presetInput = find(document, "#preset", HTMLInputElement);
const presetErrorLine = find(document, "#preset-error", HTMLElement);
const moveSceneSelect = find(document, "#move-scene", HTMLSelectElement);
const moveSecondsInput = find(document, "#move-seconds", HTMLInputElement);
const moveSecondsErrorLine = find(document, "#move-seconds-error", HTMLElement);

function showScenes(scenes: string[] | undefined, scene: string, moveScene: string): void {
  showOptions(sceneSelect, requiredSceneOptions(scenes, scene), scene);
  showOptions(moveSceneSelect, moveSceneOptions(scenes, moveScene), moveScene);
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
  fields: [sceneSelect, presetInput, moveSceneSelect, moveSecondsInput],
  connectFields(socket, sender) {
    function requestScenes(): void {
      if (obsSelect.value === "") {
        return;
      }
      const payload: ObsScenesRequest = { event: "readObsScenes", device: obsSelect.value };
      socket.send(JSON.stringify({ event: "sendToPlugin", ...sender, payload }));
    }

    obsSelect.addEventListener("change", () => {
      obsErrorLine.textContent = "";
      showScenes(undefined, sceneSelect.value, moveSceneSelect.value);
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
      if (reply.success && reply.data.device === obsSelect.value) {
        obsErrorLine.textContent = reply.data.ok ? "" : reply.data.message;
        const scenes = reply.data.ok ? reply.data.scenes : undefined;
        showScenes(scenes, sceneSelect.value, moveSceneSelect.value);
      }
    });
  },
  showKey({ settings }) {
    const saved = parseStreamViewSettings(settings);
    if (!saved.ok) {
      return "";
    }
    const { device, scene, camera, preset, moveScene = "", moveSeconds } = saved.settings;
    showScenes(undefined, scene, moveScene);
    presetInput.disabled = camera === undefined;
    presetInput.value = preset === undefined ? "" : String(preset);
    moveSecondsInput.value = String(moveSeconds);
    return device;
  },
  readSettings(device) {
    const scene = sceneSelect.value;
    const hasCamera = cameraSelect.value !== "";
    const preset = hasCamera ? parsePreset(presetInput.value) : undefined;
    const moveSeconds = parseMoveSeconds(moveSecondsInput.value);
    const isPresetMissing = hasCamera && preset === undefined;
    presetInput.disabled = !hasCamera;
    sceneErrorLine.textContent = scene === "" ? "Pick a scene." : "";
    presetErrorLine.textContent = isPresetMissing
      ? "Type a whole number from 0 to 89 for the preset."
      : "";
    moveSecondsErrorLine.textContent =
      moveSeconds === undefined ? "Type a move time from 0 to 10 seconds." : "";
    return device === "" || scene === "" || isPresetMissing || moveSeconds === undefined
      ? undefined
      : {
          device,
          scene,
          camera: cameraSelect.value || undefined,
          preset,
          moveScene: moveSceneSelect.value || undefined,
          moveSeconds,
        };
  },
});
