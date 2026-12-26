import { z } from "zod";
import { deviceOptions, type DeviceKind } from "./device-options";
import { connectDevicesSection } from "./devices-section";
import { find } from "./find-element";
import { globalSettingsMessageSchema } from "./stream-deck-messages";

const actionInfoSchema = z.object({
  action: z.string(),
  payload: z.object({ settings: z.unknown() }),
});

type KeyPanelOptions = {
  deviceKind: DeviceKind;
  fields: HTMLElement[];
  connectFields?: (socket: WebSocket, sender: { action: string; context: string }) => void;
  showKey: (key: { action: string; settings: unknown }) => string;
  readSettings: (device: string) => object | undefined;
};

export function connectKeyPanel({
  deviceKind,
  fields,
  connectFields,
  showKey,
  readSettings,
}: KeyPanelOptions): void {
  const deviceSelect = find(document, "#device", HTMLSelectElement);

  function showDevices(globalSettings: unknown, savedDevice: string): void {
    const options = deviceOptions(globalSettings, savedDevice, deviceKind).map(
      ({ value, label, isDisabled }) => {
        const option = new Option(label, value);
        option.disabled = isDisabled;
        return option;
      },
    );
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
    showDevices({}, showKey({ action, settings: payload.settings }));

    const socket = new WebSocket(`ws://127.0.0.1:${port}`);
    const send = (message: object): void => socket.send(JSON.stringify(message));

    socket.addEventListener("open", () => {
      send({ event: registerEvent, uuid });
      send({ event: "getGlobalSettings", context: uuid });
    });
    connectDevicesSection(socket, { action, context: uuid });
    connectFields?.(socket, { action, context: uuid });

    socket.addEventListener("message", ({ data }) => {
      const message = globalSettingsMessageSchema.safeParse(JSON.parse(data));
      if (message.success) {
        showDevices(message.data.payload.settings, deviceSelect.value);
      }
    });

    const saveSettings = (): void => {
      const settings = readSettings(deviceSelect.value);
      if (settings !== undefined) {
        send({ event: "setSettings", action, context: uuid, payload: settings });
      }
    };
    for (const field of [deviceSelect, ...fields]) {
      field.addEventListener("change", saveSettings);
    }
  }

  Object.assign(globalThis, { connectElgatoStreamDeckSocket });
}
