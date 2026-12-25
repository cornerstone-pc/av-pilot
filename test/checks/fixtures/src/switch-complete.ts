type Motion = { kind: "stopped" } | { kind: "zoom"; speed: number } | { kind: "focus" };

export function describeMotion(motion: Motion, report: (text: string) => void): void {
  switch (motion.kind) {
    case "stopped":
      report("stopped");
      return;
    case "zoom":
      report(`zoom at ${motion.speed}`);
      return;
    case "focus":
      report("focus");
      return;
  }
}
