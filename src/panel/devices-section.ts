import { saveDevicesReplySchema, type SaveDevicesMessage } from "../config/device-messages";
import {
  describeDevice,
  deviceFormSchema,
  emptyForm,
  formOf,
  listDevices,
  protocolChoices,
  removeDevice,
  saveForm,
  type DeviceForm,
  type ListedDevice,
} from "./device-form";
import { globalSettingsMessageSchema, pluginMessageSchema } from "./stream-deck-messages";

const template = `
  <style>
    #devices h2 { margin: 16px 0 8px; font-size: 12px; }
    #devices ul { margin: 0 0 12px; padding: 0; list-style: none; }
    #devices li { display: flex; gap: 4px; align-items: center; margin-bottom: 8px; }
    #devices li span { flex: 1; min-width: 0; overflow-wrap: anywhere; }
    #devices small { display: block; color: #a8a8a8; }
    #devices [hidden] { display: none; }
    #devices input, #devices button {
      min-width: 0; padding: 4px; border: 0; background: #3d3d3d; color: inherit; font: inherit;
    }
    #devices button { padding: 4px 8px; cursor: pointer; }
    #devices [role="alert"] { margin: 0 0 8px; color: #ff8a80; }
  </style>
  <h2>Devices</h2>
  <p data-empty>No devices yet</p>
  <ul></ul>
  <form novalidate>
    <h2 data-title></h2>
    <label>Type
      <select name="kind">
        <option value="x32">X32 mixer</option>
        <option value="ptzoptics">PTZOptics camera</option>
      </select>
    </label>
    <label>Name <input name="name" autocomplete="off" /></label>
    <label>Host <input name="host" placeholder="192.168.1.20" autocomplete="off" /></label>
    <label>Port <input name="port" type="number" /></label>
    <label data-protocol>Protocol <select name="protocol"></select></label>
    <p role="alert"></p>
    <button type="submit">Save</button>
    <button type="button" data-cancel>Cancel</button>
  </form>
`;

function find<T extends Element>(root: ParentNode, selector: string, type: new () => T): T {
  const element = root.querySelector(selector);
  if (!(element instanceof type)) {
    throw new Error(`The panel has no element ${selector}`);
  }
  return element;
}

export function connectDevicesSection(
  socket: WebSocket,
  sender: { action: string; context: string },
): void {
  const section = find(document, "#devices", HTMLElement);
  section.innerHTML = template;
  const list = find(section, "ul", HTMLUListElement);
  const emptyLine = find(section, "[data-empty]", HTMLElement);
  const form = find(section, "form", HTMLFormElement);
  const title = find(section, "[data-title]", HTMLElement);
  const kindSelect = find(section, "[name=kind]", HTMLSelectElement);
  const nameInput = find(section, "[name=name]", HTMLInputElement);
  const hostInput = find(section, "[name=host]", HTMLInputElement);
  const portInput = find(section, "[name=port]", HTMLInputElement);
  const protocolLabel = find(section, "[data-protocol]", HTMLElement);
  const protocolSelect = find(section, "[name=protocol]", HTMLSelectElement);
  const errorLine = find(section, "[role=alert]", HTMLElement);
  const cancelButton = find(section, "[data-cancel]", HTMLButtonElement);

  let devices: ListedDevice[] = [];
  let editedName: string | undefined;
  let finishSave = (): void => {};

  function fillForm({ kind, name, host, port, protocol }: DeviceForm): void {
    kindSelect.value = kind;
    nameInput.value = name;
    hostInput.value = host;
    portInput.value = port;
    protocolSelect.replaceChildren(
      ...protocolChoices(protocol).map((choice) => new Option(choice, choice)),
    );
    protocolSelect.value = protocol;
    protocolLabel.hidden = kind !== "ptzoptics";
  }

  function readForm(): DeviceForm {
    return deviceFormSchema.parse(Object.fromEntries(new FormData(form)));
  }

  function openForm(device?: ListedDevice): void {
    editedName = device?.name;
    title.textContent = device ? `Edit ${device.name}` : "Add a device";
    cancelButton.hidden = device === undefined;
    errorLine.textContent = "";
    fillForm(device ? formOf(device) : emptyForm("x32"));
  }

  function save(candidates: ListedDevice[], onSaved: () => void): void {
    const payload: SaveDevicesMessage = { event: "saveDevices", devices: candidates };
    errorLine.textContent = "";
    finishSave = onSaved;
    socket.send(JSON.stringify({ event: "sendToPlugin", ...sender, payload }));
  }

  function createButton(label: string, name: string, onClick: () => void): HTMLButtonElement {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    button.ariaLabel = `${label} ${name}`;
    button.addEventListener("click", onClick);
    return button;
  }

  function createItem(device: ListedDevice): HTMLLIElement {
    const { name } = device;
    const details = document.createElement("small");
    details.textContent = describeDevice(device);
    const text = document.createElement("span");
    text.append(name, details);
    const item = document.createElement("li");
    item.append(
      text,
      createButton("Edit", name, () => {
        openForm(device);
        nameInput.focus();
      }),
      createButton("Remove", name, () =>
        save(removeDevice(devices, name), () => {
          if (editedName === name) {
            openForm();
          }
        }),
      ),
    );
    return item;
  }

  function showDevices(globalSettings: unknown): void {
    devices = listDevices(globalSettings);
    list.replaceChildren(...devices.map(createItem));
    emptyLine.hidden = devices.length > 0;
  }

  function showReply(payload: unknown): void {
    const reply = saveDevicesReplySchema.safeParse(payload);
    if (!reply.success) {
      return;
    }
    switch (reply.data.event) {
      case "devicesSaved":
        finishSave();
        return;
      case "devicesRejected":
        errorLine.textContent = reply.data.message;
    }
  }

  kindSelect.addEventListener("change", () => {
    const { kind, name, host } = readForm();
    fillForm({ ...emptyForm(kind), name, host });
  });

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    save(saveForm(devices, readForm(), editedName), openForm);
  });

  cancelButton.addEventListener("click", () => openForm());

  socket.addEventListener("message", ({ data }) => {
    const message: unknown = JSON.parse(data);
    const settingsMessage = globalSettingsMessageSchema.safeParse(message);
    if (settingsMessage.success) {
      showDevices(settingsMessage.data.payload.settings);
    }
    const pluginMessage = pluginMessageSchema.safeParse(message);
    if (pluginMessage.success) {
      showReply(pluginMessage.data.payload);
    }
  });

  showDevices({});
  openForm();
}
