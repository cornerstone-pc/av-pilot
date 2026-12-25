import { spawnSync } from "node:child_process";
import { globSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";

export type NodeRuntime = { path: string; version: string };

function candidatePaths(major: string): string[] {
  const { PATH = "", NVM_DIR = join(homedir(), ".nvm") } = process.env;
  const nvmPaths = globSync(join(NVM_DIR, `versions/node/v${major}.*/bin/node`));
  const newestFirst = nvmPaths.toSorted((left, right) =>
    right.localeCompare(left, "en", { numeric: true }),
  );
  const searchFolders = PATH.split(delimiter).filter((folder) => folder !== "");
  return [
    ...newestFirst,
    `/opt/homebrew/opt/node@${major}/bin/node`,
    `/usr/local/opt/node@${major}/bin/node`,
    ...searchFolders.map((folder) => join(folder, "node")),
  ];
}

export function findNode(major: string): NodeRuntime | undefined {
  for (const path of candidatePaths(major)) {
    const { status, stdout } = spawnSync(path, ["--version"], { encoding: "utf8" });
    const version = status === 0 ? stdout.trim() : "";
    if (version.startsWith(`v${major}.`)) {
      return { path, version };
    }
  }
  return undefined;
}
