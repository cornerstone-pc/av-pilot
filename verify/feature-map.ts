import { readFileSync } from "node:fs";
import { join } from "node:path";
import { repoRoot } from "./plugin-folder";

export const unverifiedHeadings = [
  "Unverified until a test in the real Stream Deck app",
  "Unverified until a church-booth smoke test",
];

export function readFeatureFile(feature: string): string {
  return readFileSync(join(repoRoot, "verify-map/features", `${feature}.md`), "utf8");
}

export function listUnder(heading: string, markdown: string): string[] {
  const lines = markdown.split("\n");
  const start = lines.findIndex((line) => /^#+ /.test(line) && line.endsWith(` ${heading}`));
  if (start === -1) {
    throw new Error(`The feature file has no heading "${heading}"`);
  }
  const section = lines.slice(start + 1);
  const end = section.findIndex((line) => /^#+ /.test(line));
  return section
    .slice(0, end === -1 ? undefined : end)
    .filter((line) => line.startsWith("- "))
    .map((line) => line.slice(2));
}
