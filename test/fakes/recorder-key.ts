import type { KeyPort, RecorderImage } from "../../src/actions/recorder-keys";

export function recordRecorderKey() {
  const states: RecorderImage[] = [];
  const titles: (string | undefined)[] = [];
  let alerts = 0;
  const port: KeyPort = {
    setState: (state) => states.push(state),
    setTitle: (title) => titles.push(title),
    showAlert() {
      alerts += 1;
    },
  };
  return {
    port,
    alerts: () => alerts,
    state: () => states.at(-1),
    title: () => titles.at(-1),
  };
}
