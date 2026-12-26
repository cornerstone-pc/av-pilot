import type { KeyPort, MuteState } from "../../src/actions/mute-keys";

export function recordMuteKey() {
  const states: MuteState[] = [];
  const waiting = new Set<() => void>();
  let alerts = 0;
  const port: KeyPort = {
    setState(state) {
      states.push(state);
      for (const resolve of waiting) {
        resolve();
      }
    },
    showAlert() {
      alerts += 1;
    },
  };
  return {
    port,
    alerts: () => alerts,
    state: () => states.at(-1),
    async waitForState(state: MuteState): Promise<void> {
      while (states.at(-1) !== state) {
        const { promise, resolve } = Promise.withResolvers<void>();
        waiting.add(resolve);
        await promise;
        waiting.delete(resolve);
      }
    },
  };
}
