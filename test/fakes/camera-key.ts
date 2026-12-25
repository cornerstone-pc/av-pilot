import type { KeyPort } from "../../src/actions/camera-presets";

export function recordCameraKey() {
  const marks: ("ok" | "alert")[] = [];
  const firstMark = Promise.withResolvers<void>();

  function show(mark: "ok" | "alert"): void {
    marks.push(mark);
    firstMark.resolve();
  }

  const port: KeyPort = { showOk: () => show("ok"), showAlert: () => show("alert") };
  return { port, marks: () => [...marks], firstMark: firstMark.promise };
}
