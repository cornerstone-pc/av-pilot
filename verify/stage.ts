import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright";
import type { Cleanup } from "./cleanup";
import {
  startCameraFake,
  startObsFake,
  startSilentConsole,
  startSpotifyFake,
  startX32Fake,
  type DeviceFake,
  type SpotifyFake,
} from "./device-fakes";
import { openPanel, type Panel } from "./panel";
import { panelPage, type ActionName } from "./plugin-folder";
import { startPlugin } from "./plugin-process";
import { startStreamDeckHost, type StreamDeckHost } from "./stream-deck-host";
import { waitUntil } from "./wait";

type Step = (action: string, prove: () => Promise<string>) => Promise<void>;

export type Stage = {
  step: Step;
  deck: StreamDeckHost;
  spotify: SpotifyFake;
  openPanel: (openedAtMs?: number) => Promise<Panel>;
  restartPlugin: () => Promise<string>;
  readPluginLog: () => Promise<string>;
  startX32: (name?: string) => ReturnType<typeof startX32Fake>;
  startCamera: (
    ...options: Parameters<typeof startCameraFake>
  ) => ReturnType<typeof startCameraFake>;
  startObs: (password: string) => ReturnType<typeof startObsFake>;
  startSilentConsole: () => ReturnType<typeof startSilentConsole>;
};

export type Journey = {
  id: string;
  action: ActionName;
  isInMultiAction?: boolean;
  run: (stage: Stage) => Promise<void>;
};

type JourneyOptions = {
  journey: Journey;
  nodePath: string;
  evidenceFolder: string;
  cleanup: Cleanup;
  report: (line: string) => void;
};

function reasonOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export async function runJourney({
  journey,
  nodePath,
  evidenceFolder,
  cleanup,
  report,
}: JourneyOptions): Promise<boolean> {
  await mkdir(evidenceFolder, { recursive: true });
  let currentStep = "Launch";
  let panel: Panel | undefined;
  let hasPassed = true;

  function fail(error: unknown): void {
    hasPassed = false;
    report(`FAIL ${journey.id}: ${currentStep}: ${reasonOf(error)}`);
  }

  async function addFake<Fake extends DeviceFake>(name: string, start: () => Promise<Fake>) {
    const fake = await start();
    cleanup.add(async () => {
      await fake.stop();
      const lines = fake.packetLog().map((packet) => `${JSON.stringify(packet)}\n`);
      await writeFile(join(evidenceFolder, `${name}-packets.jsonl`), lines.join(""));
    });
    return fake;
  }

  try {
    const deck = startStreamDeckHost(journey.action, {
      isInMultiAction: journey.isInMultiAction,
    });
    cleanup.add(() => deck.stop(join(evidenceFolder, "host-messages.jsonl")));
    const spotify = await addFake("spotify", startSpotifyFake);
    const pluginOptions = {
      nodePath,
      pluginArguments: deck.pluginArguments,
      spotifyUrl: spotify.url,
    };
    let plugin = await startPlugin({ ...pluginOptions, evidenceFolder });
    cleanup.add(() => plugin.stop());
    const browser = await chromium.launch({ handleSIGINT: false, handleSIGTERM: false });
    cleanup.add(() => browser.close());

    const step: Step = async (action, prove) => {
      currentStep = action;
      const proof = await prove();
      const problem = deck.problem() ?? panel?.problem();
      if (problem !== undefined) {
        throw new Error(problem);
      }
      report(`pass ${journey.id}: ${action}: ${proof}`);
    };

    await step("Launch", async () => {
      await waitUntil("the plugin registers", () => deck.isConnected("plugin"));
      deck.placeKey();
      const hasLiveState = ["mute-group", "mute-channel", "recorder"].includes(journey.action);
      const readySignal = hasLiveState ? "showAlert" : "getGlobalSettings";
      await waitUntil(`the plugin sends ${readySignal}`, () =>
        deck.receivedSince(0).some(({ event }) => event === readySignal),
      );
      return `plugin pid ${plugin.pid}, host port ${deck.port}`;
    });

    await journey.run({
      step,
      deck,
      spotify,
      async restartPlugin() {
        await plugin.stop();
        await waitUntil("the plugin disconnects", () => !deck.isConnected("plugin"));
        const restartFolder = join(evidenceFolder, "after-restart");
        await mkdir(restartFolder);
        plugin = await startPlugin({ ...pluginOptions, evidenceFolder: restartFolder });
        await waitUntil("the plugin registers again", () => deck.isConnected("plugin"));
        deck.placeKey();
        return `plugin pid ${plugin.pid}`;
      },
      readPluginLog: () => plugin.readLog(),
      async openPanel(openedAtMs) {
        if (panel !== undefined) {
          await panel.close();
          await waitUntil("the panel closes", () => !deck.isConnected("panel"));
        }
        panel = await openPanel({
          browser,
          pluginFolder: plugin.folder,
          pagePath: panelPage(deck.action()),
          panelArguments: deck.panelArguments(),
          evidenceFolder,
          openedAtMs,
        });
        await waitUntil("the panel registers", () => deck.isConnected("panel"));
        return panel;
      },
      startX32: (name = "x32") => addFake(name, startX32Fake),
      startCamera: (options) => addFake("camera", () => startCameraFake(options)),
      startObs: (password) => addFake("obs", () => startObsFake(password)),
      startSilentConsole: () => addFake("silent-console", startSilentConsole),
    });
    currentStep = "End";
    if (!plugin.isRunning()) {
      throw new Error("The plugin process stopped before the end of the journey");
    }
    await panel?.screenshot("end");
  } catch (error) {
    fail(error);
    await panel?.screenshot("failure").catch(() => {});
  }
  try {
    currentStep = "Cleanup";
    await cleanup.run();
  } catch (error) {
    fail(error);
  }
  return hasPassed;
}
