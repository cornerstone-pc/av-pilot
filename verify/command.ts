import { parseArgs } from "node:util";

export const usage = `Usage:
  bun run verify -- <feature> [--evidence <dir>]
  bun run verify -- <feature>/<journey> [--evidence <dir>]
  bun run verify -- doctor
  bun run verify -- list`;

type Command =
  | { kind: "doctor" }
  | { kind: "list" }
  | { kind: "run"; feature: string; journey?: string; evidence?: string }
  | { kind: "invalid" };

export function parseCommand(args: string[]): Command {
  try {
    const { positionals, values } = parseArgs({
      args: args[0] === "--" ? args.slice(1) : args,
      allowPositionals: true,
      options: { evidence: { type: "string" } },
    });
    const [target, ...extraTargets] = positionals;
    if (target === undefined || extraTargets.length > 0) {
      return { kind: "invalid" };
    }
    if (target === "doctor" || target === "list") {
      return { kind: target };
    }
    const [feature = "", journey, ...extraParts] = target.split("/");
    if (extraParts.length > 0) {
      return { kind: "invalid" };
    }
    return { kind: "run", feature, journey, evidence: values.evidence };
  } catch {
    return { kind: "invalid" };
  }
}
