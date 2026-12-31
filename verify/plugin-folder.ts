import { readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";

export const repoRoot = join(import.meta.dirname, "..");
export const pluginFolder = join(repoRoot, "com.cornerstone-pc.av-pilot.sdPlugin");
export const compiledFiles = [
  "bin/plugin.js",
  "bin/mute-group-panel.js",
  "bin/mute-channel-panel.js",
  "bin/fade-fader-panel.js",
  "bin/raw-osc-panel.js",
  "bin/recorder-panel.js",
  "bin/play-at-timestamp-panel.js",
  "bin/play-pause-panel.js",
  "bin/camera-preset-panel.js",
  "bin/stream-view-panel.js",
  "bin/mic-state-panel.js",
  "bin/one-speaker-panel.js",
];

const manifestSchema = z.object({
  UUID: z.string(),
  Version: z.string(),
  Nodejs: z.object({ Version: z.string() }),
  Actions: z.array(z.object({ UUID: z.string(), PropertyInspectorPath: z.string() })),
});

export const manifest = manifestSchema.parse(
  JSON.parse(readFileSync(join(pluginFolder, "manifest.json"), "utf8")),
);

export type ActionName =
  | "mute-group"
  | "mute-channel"
  | "fade-fader"
  | "raw-osc"
  | "recorder"
  | "play-at-timestamp"
  | "play-pause"
  | "recall-preset"
  | "save-preset"
  | "stream-view"
  | "mic-state"
  | "one-speaker";

export function actionId(name: ActionName): string {
  return `${manifest.UUID}.${name}`;
}

export function panelPage(name: ActionName): string {
  const action = manifest.Actions.find(({ UUID }) => UUID === actionId(name));
  if (action === undefined) {
    throw new Error(`The manifest has no action ${name}`);
  }
  return action.PropertyInspectorPath;
}
