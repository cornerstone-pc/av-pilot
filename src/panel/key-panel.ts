import { z } from "zod";
import {
  deviceOptions,
  optionalDeviceOptions,
  selectedDevice,
  type DeviceKind,
} from "./device-options";
import { connectDevicesSection } from "./devices-section";
import { find } from "./find-element";
import { createPluginSender, type PanelSocket, type SendToPlugin } from "./plugin-sender";
import { showOptions } from "./show-options";
import { globalSettingsMessageSchema } from "./stream-deck-messages";

const actionInfoSchema = z.object({
  action: z.string(),
  payload: z.object({ settings: z.unknown() }),
});

type OptionalDeviceField = {
  select: HTMLSelectElement;
  deviceKind: DeviceKind;
  emptyLabel: string;
  savedDevice: (settings: unknown) => string;
};

type KeyPanelOptions = {
  deviceKind: DeviceKind;
  optionalDevice?: OptionalDeviceField;
  fields: HTMLElement[];
  connectFields?: (socket: PanelSocket, sendToPlugin: SendToPlugin) => void;
  showKey: (key: { action: string; settings: unknown }) => string;
  readSettings: (device: string) => object | undefined;
};

export function connectKeyPanel({
  deviceKind,
  optionalDevice,
  fields,
  connectFields,
  showKey,
  readSettings,
}: KeyPanelOptions): void {
  const deviceSelect = find(document, "#device", HTMLSelectElement);

  function showDevices(globalSettings: unknown, savedDevice: string): void {
    const options = deviceOptions(globalSettings, savedDevice, deviceKind);
    showOptions(deviceSelect, options, selectedDevice(globalSettings, savedDevice, deviceKind));
  }

  function showOptionalDevices(
    field: OptionalDeviceField,
    globalSettings: unknown,
    savedDevice: string,
  ): void {
    const options = optionalDeviceOptions(globalSettings, savedDevice, field);
    const selected = selectedDevice(globalSettings, savedDevice, field.deviceKind);
    showOptions(field.select, options, selected);
  }

  function connectElgatoStreamDeckSocket(
    port: string,
    uuid: string,
    registerEvent: string,
    _info: string,
    actionInfo: string,
  ): void {
    const { action, payload } = actionInfoSchema.parse(JSON.parse(actionInfo));
    let savedDevice = showKey({ action, settings: payload.settings });
    let savedOptionalDevice = optionalDevice?.savedDevice(payload.settings) ?? "";
    showDevices({}, savedDevice);
    if (optionalDevice !== undefined) {
      showOptionalDevices(optionalDevice, {}, savedOptionalDevice);
    }

    const socket = new WebSocket(`ws://127.0.0.1:${port}`);
    const send = (message: object): void => socket.send(JSON.stringify(message));
    const sendToPlugin = createPluginSender(socket, { action, context: uuid });

    socket.addEventListener("open", () => {
      send({ event: registerEvent, uuid });
      send({ event: "getGlobalSettings", context: uuid });
    });
    connectDevicesSection(socket, sendToPlugin);
    connectFields?.(socket, sendToPlugin);

    socket.addEventListener("message", ({ data }) => {
      const message = globalSettingsMessageSchema.safeParse(JSON.parse(data));
      if (message.success) {
        const { settings } = message.data.payload;
        showDevices(settings, savedDevice);
        if (optionalDevice !== undefined) {
          showOptionalDevices(optionalDevice, settings, savedOptionalDevice);
        }
      }
    });

    const saveSettings = (): void => {
      savedDevice = deviceSelect.value;
      savedOptionalDevice = optionalDevice?.select.value ?? "";
      const settings = readSettings(deviceSelect.value);
      if (settings !== undefined) {
        send({ event: "setSettings", action, context: uuid, payload: settings });
      }
    };
    const deviceSelects = optionalDevice ? [deviceSelect, optionalDevice.select] : [deviceSelect];
    for (const field of [...deviceSelects, ...fields]) {
      field.addEventListener("change", saveSettings);
    }
  }

  Object.assign(globalThis, { connectElgatoStreamDeckSocket });
}
