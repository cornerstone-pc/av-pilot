import { appendFileSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { createCleanup } from "./cleanup";
import { parseCommand, usage } from "./command";
import { runDoctor } from "./doctor";
import { listUnder, readFeatureFile, unverifiedHeadings } from "./feature-map";
import { features } from "./journeys";
import { repoRoot } from "./plugin-folder";
import { runJourney } from "./stage";

type RunOptions = { feature: string; journey?: string; evidence?: string };

function defaultEvidenceFolder(): string {
  const timestamp = new Date().toISOString().replaceAll(":", "-");
  return join(repoRoot, ".scratch/verify", timestamp);
}

function print(line: string): void {
  console.log(line);
}

async function run({ feature, journey, evidence }: RunOptions): Promise<number> {
  const journeys = features
    .filter(({ name }) => name === feature)
    .flatMap((found) => found.journeys)
    .filter(({ id }) => journey === undefined || id === journey);
  if (journeys.length === 0) {
    print("No such feature or journey. Run: bun run verify -- list");
    return 2;
  }
  const evidenceFolder = evidence === undefined ? defaultEvidenceFolder() : resolve(evidence);
  if (existsSync(evidenceFolder) && readdirSync(evidenceFolder).length > 0) {
    print(`The evidence folder is not empty: ${evidenceFolder}`);
    return 2;
  }
  mkdirSync(evidenceFolder, { recursive: true });

  function report(line: string): void {
    print(line);
    appendFileSync(join(evidenceFolder, "result.txt"), `${line}\n`);
  }

  const { node, isHealthy } = await runDoctor(report);
  if (node === undefined || !isHealthy) {
    return 2;
  }

  const cleanup = createCleanup();
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.once(signal, () => {
      report(`FAIL ${signal} stopped the run`);
      void cleanup.run().finally(() => process.exit(1));
    });
  }

  let failures = 0;
  for (const selected of journeys) {
    const hasPassed = await runJourney({
      journey: selected,
      nodePath: node.path,
      evidenceFolder: join(evidenceFolder, selected.id),
      cleanup,
      report,
    });
    failures += hasPassed ? 0 : 1;
  }

  const featureFile = readFeatureFile(feature);
  for (const heading of unverifiedHeadings) {
    report(`\n${heading}:`);
    for (const item of listUnder(heading, featureFile)) {
      report(`- ${item}`);
    }
  }
  report(`\nEvidence: ${evidenceFolder}`);
  report(
    `${failures === 0 ? "PASS" : "FAIL"} ${feature}: ${journeys.length - failures} of ${journeys.length} journeys pass`,
  );
  return failures === 0 ? 0 : 1;
}

async function main(): Promise<number> {
  const command = parseCommand(process.argv.slice(2));
  switch (command.kind) {
    case "doctor":
      return (await runDoctor(print)).isHealthy ? 0 : 2;
    case "list":
      for (const { name, journeys } of features) {
        print([name, ...journeys.map(({ id }) => `  ${name}/${id}`)].join("\n"));
      }
      return 0;
    case "run":
      return await run(command);
    case "invalid":
      print(usage);
      return 2;
  }
}

process.exitCode = await main();
