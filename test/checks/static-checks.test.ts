import { describe, expect, it } from "bun:test";
import { spawnSync } from "node:child_process";
import { join, relative } from "node:path";
import { z } from "zod";

const root = join(import.meta.dirname, "../..");
const fixtures = join(import.meta.dirname, "fixtures");

const lintReportSchema = z.object({
  diagnostics: z.array(z.object({ code: z.string(), filename: z.string() })),
});

function run(binary: string, args: string[]) {
  return spawnSync(join(root, "node_modules/.bin", binary), args, { cwd: root, encoding: "utf8" });
}

describe("oxlint", () => {
  it("rejects each fixture that breaks a rule and accepts the others", () => {
    const { status, stdout } = run("oxlint", ["--deny-warnings", "--format=json", fixtures]);
    const { diagnostics } = lintReportSchema.parse(JSON.parse(stdout));
    const violations = diagnostics
      .toSorted((left, right) => left.filename.localeCompare(right.filename))
      .map(({ code, filename }) => [relative(fixtures, join(root, filename)), code]);

    expect(status).toBe(1);
    expect(violations).toEqual([
      ["src/actions/device-internals.ts", "eslint(no-restricted-imports)"],
      ["src/actions/obs-internals.ts", "eslint(no-restricted-imports)"],
      ["src/block-comment.ts", "landmines(no-comments)"],
      ["src/bun-global-property.ts", "eslint(no-restricted-properties)"],
      ["src/bun-global.ts", "eslint(no-restricted-globals)"],
      ["src/bun-import.ts", "eslint(no-restricted-imports)"],
      ["src/bun-scheme-import.ts", "eslint(no-restricted-imports)"],
      ["src/console-log.ts", "eslint(no-console)"],
      ["src/devices/ptzoptics/imports-obs.ts", "eslint(no-restricted-imports)"],
      ["src/devices/ptzoptics/imports-x32.ts", "eslint(no-restricted-imports)"],
      ["src/devices/spotify/imports-ptzoptics.ts", "eslint(no-restricted-imports)"],
      ["src/devices/x32/imports-bun.ts", "eslint(no-restricted-imports)"],
      ["src/devices/x32/imports-spotify.ts", "eslint(no-restricted-imports)"],
      ["src/devices/x32/imports-stream-deck.ts", "eslint(no-restricted-imports)"],
      ["src/doc-comment.ts", "landmines(no-comments)"],
      ["src/explicit-any.ts", "typescript(no-explicit-any)"],
      ["src/line-comment.ts", "landmines(no-comments)"],
      ["src/switch-default-hides-member.ts", "typescript(switch-exhaustiveness-check)"],
      ["src/switch-missing-member.ts", "typescript(switch-exhaustiveness-check)"],
      ["src/type-cast.ts", "typescript(consistent-type-assertions)"],
      ["test/module-mock.ts", "eslint(no-restricted-properties)"],
    ]);
  });
});

describe("knip", () => {
  it("rejects an unused file, an unused export, and an unused dependency", () => {
    const { status, stdout } = run("knip", [
      "--no-progress",
      "--reporter=compact",
      `--directory=${join(fixtures, "knip")}`,
    ]);

    expect(status).toBe(1);
    expect(stdout).toContain("Unused files (1)\nunused-file.ts");
    expect(stdout).toContain("Unused dependencies (1)\npackage.json: zod");
    expect(stdout).toContain("Unused exports (1)\nports.ts: unusedPort");
  });
});

describe("fmt:check", () => {
  function checkFormat(input: string) {
    const args = ["run", "fmt:check", "--stdin-filepath=src/example.ts"];
    return spawnSync(process.execPath, args, { cwd: root, encoding: "utf8", input }).status;
  }

  const lineOf100Columns = `export const name = "${"a".repeat(77)}";\n`;
  const lineOf101Columns = `export const name = "${"a".repeat(78)}";\n`;

  it.each([
    ["single quotes", "export const host = '192.0.2.10';\n"],
    ["a line over 100 columns", lineOf101Columns],
  ])("rejects %s", (_case, input) => {
    expect(checkFormat(input)).toBe(1);
  });

  it("accepts a line of 100 columns", () => {
    expect(checkFormat(lineOf100Columns)).toBe(0);
  });
});

describe("tsc", () => {
  it("rejects each fixture that breaks strict types", () => {
    const { status, stdout } = run("tsc", ["--pretty", "false", "-p", join(fixtures, "types")]);

    expect(status).not.toBe(0);
    expect(stdout).toContain("implicit-any.ts(1,26): error TS7006");
    expect(stdout).toContain("null-assignment.ts(1,14): error TS2322");
    expect(stdout).toContain("unchecked-index.ts(3,14): error TS2322");
  });

  it("rejects a panel request that the plugin does not know and a send past the typed sender", () => {
    const { status, stdout } = run("tsc", ["--pretty", "false", "-p", join(fixtures, "panel")]);

    expect(status).not.toBe(0);
    expect(stdout).toContain(
      "unknown-request.ts(7,20): error TS2322: Type '\"readSomethingNew\"' is not assignable",
    );
    expect(stdout).toContain("direct-send.ts(7,12): error TS2339: Property 'send' does not exist");
  });
});
