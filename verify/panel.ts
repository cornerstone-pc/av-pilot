import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { Browser } from "playwright";
import { assertLoopbackHost, malformedHost } from "./device-host";

type PanelOptions = {
  browser: Browser;
  pluginFolder: string;
  pagePath: string;
  panelArguments: string[];
  evidenceFolder: string;
  openedAtMs?: number;
};

type DeviceFields = {
  type?: "X32 mixer" | "PTZOptics camera" | "Spotify" | "OBS";
  name?: string;
  host?: string;
  port?: number;
  clientId?: string;
  password?: string;
};

type KeyField =
  | "Device"
  | "Group"
  | `Group ${number}`
  | "Group not in use"
  | "Group in use"
  | "Strip"
  | "Mode"
  | "Song"
  | "Playback device"
  | "OBS"
  | "Scene"
  | "Camera"
  | "Cover scene";

type FadeField = "Level (dB)" | "Duration (s)";

type SongField = "Playlist link" | "Track link" | "Start time";

type SongPageButton = "Previous" | "Next";

type ArgumentType = "None" | "Int" | "Float" | "Text";

const actionLimitMs = 5000;

const songErrorLines: Record<SongField, string> = {
  "Playlist link": "#playlist-error",
  "Track link": "#track-error",
  "Start time": "#start-time-error",
};

export type Panel = Awaited<ReturnType<typeof openPanel>>;

export async function openPanel({
  browser,
  pluginFolder,
  pagePath,
  panelArguments,
  evidenceFolder,
  openedAtMs,
}: PanelOptions) {
  const page = await browser.newPage({ viewport: { width: 400, height: 620 } });
  page.setDefaultTimeout(actionLimitMs);
  if (openedAtMs !== undefined) {
    await page.clock.setFixedTime(openedAtMs);
  }
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(pathToFileURL(join(pluginFolder, pagePath)).href);
  const parameters = panelArguments.map((argument) => JSON.stringify(argument)).join(",");
  await page.evaluate(`connectElgatoStreamDeckSocket(${parameters})`);

  const devices = page.locator("#devices");
  const keyField = (field: KeyField) => page.getByRole("combobox", { name: field, exact: true });
  const deviceField = (name: string) => devices.getByRole("textbox", { name, exact: true });
  const passwordField = devices.getByLabel("Password", { exact: true });
  const presetField = page.getByRole("spinbutton", { name: "Preset", exact: true });
  const fadeField = (field: FadeField) =>
    page.getByRole("spinbutton", { name: field, exact: true });
  const coverTimeField = page.getByRole("spinbutton", { name: "Max cover time (s)", exact: true });
  const addressField = page.getByRole("textbox", { name: "Address", exact: true });
  const argumentType = (number: number) =>
    page.getByRole("combobox", { name: `Argument ${number} type`, exact: true });
  const argumentValue = (number: number) =>
    page.getByRole("textbox", { name: `Argument ${number} value`, exact: true });
  const songField = (field: SongField) => page.getByRole("textbox", { name: field, exact: true });
  const songStartTime = (song: string) =>
    page.locator("#songs").getByRole("textbox", { name: song, exact: true });
  const songPages = page.locator("#song-pages");
  const songPageButton = (name: SongPageButton) =>
    songPages.getByRole("button", { name, exact: true });
  const button = (name: string) => devices.getByRole("button", { name, exact: true });

  return {
    problem: (): string | undefined => errors[0],
    selected: (field: KeyField): Promise<string> =>
      keyField(field).locator("option:checked").innerText(),
    async pick(field: KeyField, label: string): Promise<void> {
      await keyField(field).selectOption({ label });
    },
    choices: (field: KeyField): Promise<string[]> =>
      keyField(field).locator("option").allInnerTexts(),
    preset: (): Promise<string> => presetField.inputValue(),
    async typePreset(text: string): Promise<void> {
      await presetField.fill(text);
      await presetField.press("Tab");
    },
    presetError: (): Promise<string> => page.locator("#preset-error").innerText(),
    coverTime: (): Promise<string> => coverTimeField.inputValue(),
    async typeCoverTime(text: string): Promise<void> {
      await coverTimeField.fill(text);
      await coverTimeField.press("Tab");
    },
    coverTimeError: (): Promise<string> => page.locator("#cover-seconds-error").innerText(),
    showsCoverTimeLine: (): Promise<boolean> =>
      page
        .getByText(
          "The stream leaves the cover scene as soon as the camera stops. This is the longest that it waits.",
          { exact: true },
        )
        .isVisible(),
    obsError: (): Promise<string> => page.locator("#obs-error").innerText(),
    fadeValue: (field: FadeField): Promise<string> => fadeField(field).inputValue(),
    async typeFadeValue(field: FadeField, text: string): Promise<void> {
      await fadeField(field).fill(text);
      await fadeField(field).press("Tab");
    },
    levelError: (): Promise<string> => page.locator("#level-error").innerText(),
    durationError: (): Promise<string> => page.locator("#duration-error").innerText(),
    address: (): Promise<string> => addressField.inputValue(),
    async typeAddress(text: string): Promise<void> {
      await addressField.fill(text);
      await addressField.press("Tab");
    },
    addressError: (): Promise<string> => page.locator("#address-error").innerText(),
    selectedArgumentType: (number: number): Promise<string> =>
      argumentType(number).locator("option:checked").innerText(),
    argumentText: (number: number): Promise<string> => argumentValue(number).inputValue(),
    async pickArgumentType(number: number, type: ArgumentType): Promise<void> {
      await argumentType(number).selectOption({ label: type });
    },
    async typeArgument(number: number, text: string): Promise<void> {
      await argumentValue(number).fill(text);
      await argumentValue(number).press("Tab");
    },
    argumentError: (number: number): Promise<string> =>
      page.locator(`#argument-${number}-error`).innerText(),
    songText: (field: SongField): Promise<string> => songField(field).inputValue(),
    async typeSongText(field: SongField, text: string): Promise<void> {
      await songField(field).fill(text);
      await songField(field).press("Tab");
    },
    songError: (field: SongField): Promise<string> =>
      page.locator(songErrorLines[field]).innerText(),
    loadSongs: (): Promise<void> =>
      page.getByRole("button", { name: "Load songs", exact: true }).click(),
    listedSongs: (): Promise<string[]> =>
      page.locator("#songs [data-name]").filter({ visible: true }).allInnerTexts(),
    showsSongPages: (): Promise<boolean> => songPages.isVisible(),
    songNumbers: (): Promise<string> => songPages.locator("#song-numbers").innerText(),
    chooseSongPage: (name: SongPageButton): Promise<void> => songPageButton(name).click(),
    isSongPageDisabled: (name: SongPageButton): Promise<boolean> =>
      songPageButton(name).isDisabled(),
    songStartTime: (song: string): Promise<string> => songStartTime(song).inputValue(),
    async typeSongStartTime(song: string, text: string): Promise<void> {
      await songStartTime(song).fill(text);
      await songStartTime(song).press("Tab");
    },
    songStartTimeErrors: async (): Promise<string[]> =>
      (await page.locator("#songs").getByRole("alert").allInnerTexts()).filter(
        (text) => text !== "",
      ),
    playbackDeviceOptions: (): Promise<string[]> =>
      keyField("Playback device").locator("option").allInnerTexts(),
    showsHoldLine: (): Promise<boolean> =>
      page.getByText("Hold the key for one second to save.", { exact: true }).isVisible(),
    deviceOptions: (): Promise<string[]> => keyField("Device").locator("option").allInnerTexts(),
    async fillDevice(fields: DeviceFields): Promise<void> {
      const { type, name, host, port, clientId, password } = fields;
      if (type !== undefined) {
        await devices.getByRole("combobox", { name: "Type", exact: true }).selectOption(type);
      }
      if (name !== undefined) {
        await deviceField("Name").fill(name);
      }
      if (host !== undefined) {
        assertLoopbackHost(host);
        await deviceField("Host").fill(host);
      }
      if (port !== undefined) {
        await devices.getByRole("spinbutton", { name: "Port", exact: true }).fill(String(port));
      }
      if (clientId !== undefined) {
        await deviceField("Client ID").fill(clientId);
      }
      if (password !== undefined) {
        await passwordField.fill(password);
      }
    },
    fillMalformedHost: (): Promise<void> => deviceField("Host").fill(malformedHost),
    save: (): Promise<void> => button("Save").click(),
    cancel: (): Promise<void> => button("Cancel").click(),
    edit: (name: string): Promise<void> => button(`Edit ${name}`).click(),
    remove: (name: string): Promise<void> => button(`Remove ${name}`).click(),
    testConnection: (name: string): Promise<void> => button(`Test connection ${name}`).click(),
    isTestDisabled: (name: string): Promise<boolean> =>
      button(`Test connection ${name}`).isDisabled(),
    connectionStatus: (name: string): Promise<string> =>
      devices
        .getByRole("listitem")
        .filter({
          has: page.getByRole("button", { name: `Test connection ${name}`, exact: true }),
        })
        .getByRole("status")
        .innerText(),
    signIn: (name: string): Promise<void> => button(`Sign in ${name}`).click(),
    signOut: (name: string): Promise<void> => button(`Sign out ${name}`).click(),
    signInStatus: async (): Promise<string> =>
      (await devices.getByRole("status").allInnerTexts()).join("\n"),
    listedDevices: (): Promise<string[]> => devices.locator("li span").allInnerTexts(),
    formTitle: (): Promise<string> => devices.locator("[data-title]").innerText(),
    formName: (): Promise<string> => deviceField("Name").inputValue(),
    formPassword: (): Promise<string> => passwordField.inputValue(),
    passwordFieldType: (): Promise<string | null> => passwordField.getAttribute("type"),
    formError: (): Promise<string> => devices.getByRole("alert").innerText(),
    async screenshot(name: string): Promise<void> {
      await page.screenshot({ path: join(evidenceFolder, `panel-${name}.png`), fullPage: true });
    },
    close: (): Promise<void> => page.close(),
  };
}
