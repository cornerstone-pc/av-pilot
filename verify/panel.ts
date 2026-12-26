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
  type?: "X32 mixer" | "PTZOptics camera" | "Spotify";
  name?: string;
  host?: string;
  port?: number;
  clientId?: string;
};

type KeyField = "Device" | "Group" | "Strip" | "Mode";

type FadeField = "Level (dB)" | "Duration (s)";

const actionLimitMs = 5000;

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
  const presetField = page.getByRole("spinbutton", { name: "Preset", exact: true });
  const fadeField = (field: FadeField) =>
    page.getByRole("spinbutton", { name: field, exact: true });
  const button = (name: string) => devices.getByRole("button", { name, exact: true });

  return {
    problem: (): string | undefined => errors[0],
    selected: (field: KeyField): Promise<string> =>
      keyField(field).locator("option:checked").innerText(),
    async pick(field: KeyField, label: string): Promise<void> {
      await keyField(field).selectOption({ label });
    },
    preset: (): Promise<string> => presetField.inputValue(),
    async typePreset(text: string): Promise<void> {
      await presetField.fill(text);
      await presetField.press("Tab");
    },
    presetError: (): Promise<string> => page.locator("#preset-error").innerText(),
    fadeValue: (field: FadeField): Promise<string> => fadeField(field).inputValue(),
    async typeFadeValue(field: FadeField, text: string): Promise<void> {
      await fadeField(field).fill(text);
      await fadeField(field).press("Tab");
    },
    levelError: (): Promise<string> => page.locator("#level-error").innerText(),
    durationError: (): Promise<string> => page.locator("#duration-error").innerText(),
    showsHoldLine: (): Promise<boolean> =>
      page.getByText("Hold the key for one second to save.", { exact: true }).isVisible(),
    deviceOptions: (): Promise<string[]> => keyField("Device").locator("option").allInnerTexts(),
    async fillDevice({ type, name, host, port, clientId }: DeviceFields): Promise<void> {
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
    },
    fillMalformedHost: (): Promise<void> => deviceField("Host").fill(malformedHost),
    save: (): Promise<void> => button("Save").click(),
    cancel: (): Promise<void> => button("Cancel").click(),
    edit: (name: string): Promise<void> => button(`Edit ${name}`).click(),
    remove: (name: string): Promise<void> => button(`Remove ${name}`).click(),
    signIn: (name: string): Promise<void> => button(`Sign in ${name}`).click(),
    signOut: (name: string): Promise<void> => button(`Sign out ${name}`).click(),
    signInStatus: async (): Promise<string> =>
      (await devices.getByRole("status").allInnerTexts()).join("\n"),
    listedDevices: (): Promise<string[]> => devices.locator("li span").allInnerTexts(),
    formTitle: (): Promise<string> => devices.locator("[data-title]").innerText(),
    formName: (): Promise<string> => deviceField("Name").inputValue(),
    formError: (): Promise<string> => devices.getByRole("alert").innerText(),
    async screenshot(name: string): Promise<void> {
      await page.screenshot({ path: join(evidenceFolder, `panel-${name}.png`), fullPage: true });
    },
    close: (): Promise<void> => page.close(),
  };
}
