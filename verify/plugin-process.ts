import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { cp, mkdtemp, open, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { pluginFolder } from "./plugin-folder";

type PluginOptions = {
  nodePath: string;
  pluginArguments: string[];
  spotifyUrl: string;
  evidenceFolder: string;
};

const stopLimitMs = 3000;

export async function startPlugin({
  nodePath,
  pluginArguments,
  spotifyUrl,
  evidenceFolder,
}: PluginOptions) {
  const runFolder = await mkdtemp(join(tmpdir(), "av-pilot-verify-"));
  const folder = join(runFolder, basename(pluginFolder));
  const logs = join(folder, "logs");
  await cp(pluginFolder, folder, {
    recursive: true,
    filter: (source) => source !== join(pluginFolder, "logs"),
  });
  const output = await open(join(evidenceFolder, "plugin-output.txt"), "w");
  const child = spawn(nodePath, ["bin/plugin.js", ...pluginArguments], {
    cwd: folder,
    env: {
      ...process.env,
      AV_PILOT_SPOTIFY_ACCOUNTS_URL: spotifyUrl,
      AV_PILOT_SPOTIFY_API_URL: spotifyUrl,
    },
    stdio: ["ignore", output.fd, output.fd],
  });
  const exited = once(child, "exit");
  await once(child, "spawn");

  return {
    folder,
    pid: child.pid,
    isRunning: (): boolean => child.exitCode === null && child.signalCode === null,
    async readLog(): Promise<string> {
      const files = await readdir(logs);
      const texts = await Promise.all(files.map((name) => readFile(join(logs, name), "utf8")));
      return texts.join("");
    },
    async stop(): Promise<void> {
      child.kill();
      const killTimer = setTimeout(() => child.kill("SIGKILL"), stopLimitMs);
      await exited;
      clearTimeout(killTimer);
      await output.close();
      if (existsSync(logs)) {
        await cp(logs, join(evidenceFolder, "plugin-logs"), { recursive: true });
      }
      await rm(runFolder, { recursive: true });
    },
  };
}
