import { existsSync, globSync, statSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";
import { findNode, type NodeRuntime } from "./node-runtime";
import { compiledFiles, manifest, pluginFolder, repoRoot } from "./plugin-folder";

type Check = { name: string; ok: boolean; detail: string };

function modifiedAtMs(path: string): number {
  return statSync(path).mtimeMs;
}

function checkNode(node: NodeRuntime | undefined): Check {
  const major = manifest.Nodejs.Version;
  return {
    name: `Node.js ${major}`,
    ok: node !== undefined,
    detail: node
      ? `${node.version} at ${node.path}`
      : `not found in nvm, in Homebrew, or on PATH. Run: nvm install ${major}`,
  };
}

function checkBuild(): Check {
  const name = "compiled plugin";
  const outputs = compiledFiles.map((path) => join(pluginFolder, path));
  if (!outputs.every((path) => existsSync(path))) {
    return { name, ok: false, detail: "not built. Run: bun run build" };
  }
  const sources = [...globSync(join(repoRoot, "src/**/*.ts")), join(repoRoot, "bun.lock")];
  const isFresh = Math.min(...outputs.map(modifiedAtMs)) >= Math.max(...sources.map(modifiedAtMs));
  return {
    name,
    ok: isFresh,
    detail: isFresh ? "newer than src/" : "older than src/ or bun.lock. Run: bun run build",
  };
}

async function checkBrowser(): Promise<Check> {
  const name = "Playwright chromium";
  try {
    const browser = await chromium.launch();
    const version = browser.version();
    await browser.close();
    return { name, ok: true, detail: version };
  } catch {
    return { name, ok: false, detail: "does not start. Run: bunx playwright install chromium" };
  }
}

export async function runDoctor(
  report: (line: string) => void,
): Promise<{ node: NodeRuntime | undefined; isHealthy: boolean }> {
  const node = findNode(manifest.Nodejs.Version);
  const checks = [checkNode(node), checkBuild(), await checkBrowser()];
  for (const { name, ok, detail } of checks) {
    report(`${ok ? "ok" : "FAIL"} doctor: ${name}: ${detail}`);
  }
  return { node, isHealthy: checks.every(({ ok }) => ok) };
}
