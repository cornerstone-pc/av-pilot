import {
  connectionTestedMessageSchema,
  saveDevicesReplySchema,
  type ConnectionTestedMessage,
  type SaveDevicesMessage,
  type TestConnectionRequest,
} from "../config/device-messages";
import {
  spotifyStatusMessageSchema,
  type SpotifyRequest,
  type SpotifyStatus,
} from "../config/spotify-messages";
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
import { find } from "./find-element";
import { describeSignIn } from "./spotify-status";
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
    #devices button:disabled { opacity: 0.5; cursor: default; }
    #devices [role="alert"] { margin: 0 0 8px; color: #ff8a80; }
    #devices [data-problem] { color: #ff8a80; font-size: inherit; }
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
        <option value="spotify">Spotify</option>
        <option value="obs">OBS</option>
      </select>
    </label>
    <label>Name <input name="name" autocomplete="off" /></label>
    <label data-address>Host <input name="host" placeholder="192.168.1.20" autocomplete="off" /></label>
    <label data-address>Port <input name="port" type="number" /></label>
    <label data-protocol>Protocol <select name="protocol"></select></label>
    <label data-client-id>Client ID <input name="clientId" autocomplete="off" /></label>
    <label data-password>Password <input name="password" type="password" autocomplete="off" /></label>
    <p role="alert"></p>
    <button type="submit">Save</button>
    <button type="button" data-cancel>Cancel</button>
  </form>
`;

type StatusText = { text: string; problem: string | undefined };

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
  const addressLabels = section.querySelectorAll<HTMLElement>("[data-address]");
  const protocolLabel = find(section, "[data-protocol]", HTMLElement);
  const protocolSelect = find(section, "[name=protocol]", HTMLSelectElement);
  const clientIdLabel = find(section, "[data-client-id]", HTMLElement);
  const clientIdInput = find(section, "[name=clientId]", HTMLInputElement);
  const passwordLabel = find(section, "[data-password]", HTMLElement);
  const passwordInput = find(section, "[name=password]", HTMLInputElement);
  const errorLine = find(section, "[role=alert]", HTMLElement);
  const cancelButton = find(section, "[data-cancel]", HTMLButtonElement);

  let devices: ListedDevice[] = [];
  let spotifyStatuses: SpotifyStatus[] = [];
  const connectionTests = new Map<string, "running" | ConnectionTestedMessage>();
  let editedName: string | undefined;
  let finishSave = (): void => {};

  function fillForm(values: DeviceForm): void {
    const { kind, name, host, port, protocol, clientId, password } = values;
    kindSelect.value = kind;
    nameInput.value = name;
    hostInput.value = host;
    portInput.value = port;
    protocolSelect.replaceChildren(
      ...protocolChoices(protocol).map((choice) => new Option(choice, choice)),
    );
    protocolSelect.value = protocol;
    clientIdInput.value = clientId;
    passwordInput.value = password;
    for (const label of addressLabels) {
      label.hidden = kind === "spotify";
    }
    protocolLabel.hidden = kind !== "ptzoptics";
    clientIdLabel.hidden = kind !== "spotify";
    passwordLabel.hidden = kind !== "obs";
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

  function sendToPlugin(
    payload: SaveDevicesMessage | SpotifyRequest | TestConnectionRequest,
  ): void {
    socket.send(JSON.stringify({ event: "sendToPlugin", ...sender, payload }));
  }

  function save(candidates: ListedDevice[], onSaved: () => void): void {
    errorLine.textContent = "";
    finishSave = onSaved;
    sendToPlugin({ event: "saveDevices", devices: candidates });
  }

  function createButton(label: string, name: string, onClick: () => void): HTMLButtonElement {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    button.ariaLabel = `${label} ${name}`;
    button.addEventListener("click", onClick);
    return button;
  }

  function createStatusLine({ text, problem }: StatusText): HTMLElement {
    const line = document.createElement("small");
    line.role = "status";
    line.append(text);
    if (problem !== undefined) {
      const problemLine = document.createElement("small");
      problemLine.dataset["problem"] = "";
      problemLine.textContent = problem;
      line.append(problemLine);
    }
    return line;
  }

  function createSignInButton({ name, signIn }: SpotifyStatus): HTMLButtonElement {
    return signIn === null
      ? createButton("Sign in", name, () => sendToPlugin({ event: "signInSpotify", device: name }))
      : createButton("Sign out", name, () =>
          sendToPlugin({ event: "signOutSpotify", device: name }),
        );
  }

  function createConnectionLine(test: "running" | ConnectionTestedMessage): HTMLElement {
    if (test === "running") {
      return createStatusLine({ text: "Testing…", problem: undefined });
    }
    return createStatusLine(
      test.ok ? { text: test.message, problem: undefined } : { text: "", problem: test.message },
    );
  }

  function createTestButton(name: string): HTMLButtonElement {
    const button = createButton("Test connection", name, () => {
      connectionTests.set(name, "running");
      showItems();
      sendToPlugin({ event: "testConnection", device: name });
    });
    button.disabled = connectionTests.get(name) === "running";
    return button;
  }

  function createItem(device: ListedDevice): HTMLLIElement {
    const { name } = device;
    const details = document.createElement("small");
    details.textContent = describeDevice(device);
    const text = document.createElement("span");
    text.append(name, details);
    const item = document.createElement("li");
    item.append(text);
    const status =
      device.kind === "spotify" ? spotifyStatuses.find((spotify) => spotify.name === name) : null;
    if (status) {
      text.append(createStatusLine(describeSignIn(status, Date.now())));
      item.append(createSignInButton(status));
    }
    if (device.kind !== "spotify") {
      const test = connectionTests.get(name);
      if (test !== undefined) {
        text.append(createConnectionLine(test));
      }
      item.append(createTestButton(name));
    }
    item.append(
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

  function showItems(): void {
    list.replaceChildren(...devices.map(createItem));
  }

  function showDevices(globalSettings: unknown): void {
    devices = listDevices(globalSettings);
    showItems();
    emptyLine.hidden = devices.length > 0;
  }

  function showSpotifyStatuses(statuses: SpotifyStatus[]): void {
    spotifyStatuses = statuses;
    showItems();
  }

  function showReply(payload: unknown): void {
    const status = spotifyStatusMessageSchema.safeParse(payload);
    if (status.success) {
      showSpotifyStatuses(status.data.devices);
      return;
    }
    const tested = connectionTestedMessageSchema.safeParse(payload);
    if (tested.success) {
      connectionTests.set(tested.data.device, tested.data);
      showItems();
      return;
    }
    const reply = saveDevicesReplySchema.safeParse(payload);
    if (!reply.success) {
      return;
    }
    switch (reply.data.event) {
      case "devicesSaved":
        connectionTests.clear();
        showItems();
        finishSave();
        return;
      case "devicesRejected":
        errorLine.textContent = reply.data.message;
    }
  }

  kindSelect.addEventListener("change", () => {
    const { kind, name, host, clientId, password } = readForm();
    fillForm({ ...emptyForm(kind), name, host, clientId, password });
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

  socket.addEventListener("open", () => sendToPlugin({ event: "readSpotifyStatus" }));

  showDevices({});
  openForm();
}
