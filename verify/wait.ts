import { setTimeout as delay } from "node:timers/promises";

const pollIntervalMs = 10;

export async function waitUntil(
  condition: string,
  isMet: () => boolean | Promise<boolean>,
  limitMs = 5000,
): Promise<void> {
  const deadline = performance.now() + limitMs;
  while (!(await isMet())) {
    if (performance.now() > deadline) {
      throw new Error(`Not true within ${limitMs} ms: ${condition}`);
    }
    await delay(pollIntervalMs);
  }
}
