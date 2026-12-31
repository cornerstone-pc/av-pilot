import { createQueue } from "../../src/config/queue";
import type { WithSettings } from "../../src/config/stored-settings";

export function openSettings(initial: unknown = {}) {
  let settings = initial;
  let writes = 0;
  const enqueue = createQueue();
  const port = {
    readSettings: async (): Promise<unknown> => settings,
    async writeSettings(next: unknown): Promise<void> {
      settings = next;
      writes += 1;
    },
  };
  const withSettings: WithSettings = (task) => enqueue(() => task(port));
  return { settings: () => settings, writeCount: () => writes, withSettings };
}
