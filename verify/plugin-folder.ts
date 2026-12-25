import { readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";

export const repoRoot = join(import.meta.dirname, "..");
export const pluginFolder = join(repoRoot, "com.cornerstone-pc.av-pilot.sdPlugin");
export const compiledFiles = ["bin/plugin.js", "bin/mute-group-panel.js"];

const manifestSchema = z.object({
  UUID: z.string(),
  Version: z.string(),
  Nodejs: z.object({ Version: z.string() }),
});

export const manifest = manifestSchema.parse(
  JSON.parse(readFileSync(join(pluginFolder, "manifest.json"), "utf8")),
);
