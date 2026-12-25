import { z } from "zod";
import { parseMuteGroupSettings } from "../actions/mute-group-settings";
import { deviceOptions } from "./device-options";
import { connectDevicesSection } from "./devices-section";
import { globalSettingsMessageSchema } from "./stream-deck-messages";

const actionInfoSchema = z.object({
  action: z.string(),
  payload: z.object({ settings: z.unknown() }),
});

function findSelect(id: string): HTMLSelectElement {
  const element = document.getElementById(id);
  if (!(element instanceof HTMLSelectElement)) {
    throw new Error(`The panel has no dropdown with the id ${id}`);
  }
  return element;
}

const deviceSelect = findSelect("device");
const groupSelect = findSelect("group");
const modeSelect = findSelect("mode");

function showDevices(globalSettings: unknown, savedDevice: string): void {
  const options = deviceOptions(globalSettings, savedDevice).map(({ value, label, isDisabled }) => {
    const option = new Option(label, value);
    option.disabled = isDisabled;
    return option;
  });
  deviceSelect.replaceChildren(...options);
  deviceSelect.value = savedDevice;
}

function connectElgatoStreamDeckSocket(
  port: string,
  uuid: string,
  registerEvent: string,
  _info: string,
  actionInfo: string,
): void {
  const { action, payload } = actionInfoSchema.parse(JSON.parse(actionInfo));
  const saved = parseMuteGroupSettings(payload.settings);
  if (saved.ok) {
    groupSelect.value = String(saved.settings.group);
    modeSelect.value = saved.settings.mode;
  }
  showDevices({}, saved.ok ? saved.settings.device : "");

  const socket = new WebSocket(`ws://127.0.0.1:${port}`);
  const send = (message: object): void => socket.send(JSON.stringify(message));
  connectDevicesSection(socket, { action, context: uuid });

  socket.addEventListener("open", () => {
    send({ event: registerEvent, uuid });
    send({ event: "getGlobalSettings", context: uuid });
  });

  socket.addEventListener("message", ({ data }) => {
    const message = globalSettingsMessageSchema.safeParse(JSON.parse(data));
    if (message.success) {
      showDevices(message.data.payload.settings, deviceSelect.value);
    }
  });

  const saveSettings = (): void => {
    const settings = {
      device: deviceSelect.value,
      group: Number(groupSelect.value),
      mode: modeSelect.value,
    };
    send({ event: "setSettings", action, context: uuid, payload: settings });
  };
  for (const select of [deviceSelect, groupSelect, modeSelect]) {
    select.addEventListener("change", saveSettings);
  }
}

Object.assign(globalThis, { connectElgatoStreamDeckSocket });
