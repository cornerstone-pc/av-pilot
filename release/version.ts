import { version as baseVersion } from "../package.json";

const canaryNumberBase = 1000;

type Build = { refName: string; runNumber: string; baseVersion: string };
type Release = { version: string; prerelease: boolean };
type ReleaseChoice = { kind: string; baseVersion: string; tags: string[] };

const releaseTag =
  /^v((?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*))(?:-(?:alpha|beta)\.(0|[1-9]\d*))?$/;

export function nextTag({ kind, baseVersion, tags }: ReleaseChoice): string {
  if (!["alpha", "beta", "official"].includes(kind)) {
    throw new Error(`The kind "${kind}" is not alpha, beta, or official.`);
  }
  const officialTag = `v${baseVersion}`;
  if (tags.includes(officialTag)) {
    throw new Error(`The tag ${officialTag} exists. Raise the version in package.json.`);
  }
  if (kind === "official") {
    return officialTag;
  }
  const prereleaseNumbers = tags
    .map((tag) => releaseTag.exec(tag) ?? [])
    .filter(([, numbers, prereleaseNumber]) => numbers === baseVersion && prereleaseNumber)
    .map(([, , prereleaseNumber]) => Number(prereleaseNumber));
  return `${officialTag}-${kind}.${Math.max(0, ...prereleaseNumbers) + 1}`;
}

export function releaseVersion({ refName, runNumber, baseVersion }: Build): Release {
  if (refName === "main") {
    return { version: `${baseVersion}.${canaryNumberBase + Number(runNumber)}`, prerelease: true };
  }
  const [, numbers, prereleaseNumber] = releaseTag.exec(refName) ?? [];
  if (numbers === undefined) {
    throw new Error(`The ref ${refName} is not main, vX.Y.Z, vX.Y.Z-alpha.N, or vX.Y.Z-beta.N.`);
  }
  return {
    version: `${numbers}.${prereleaseNumber ?? "0"}`,
    prerelease: prereleaseNumber !== undefined,
  };
}

if (import.meta.main) {
  const {
    GITHUB_REF_NAME: refName = "",
    GITHUB_RUN_NUMBER: runNumber = "",
    RELEASE_KIND: kind = "",
    REMOTE_TAGS: remoteTags = "",
  } = process.env;
  try {
    let tag = refName === "main" ? "" : refName;
    if (kind) {
      if (refName !== "main") {
        throw new Error(`Run the workflow on main, not on ${refName}.`);
      }
      const tags = [...remoteTags.matchAll(/refs\/tags\/(\S+)/g)].map(([, name = ""]) => name);
      tag = nextTag({ kind, baseVersion, tags });
    }
    const { version, prerelease } = releaseVersion({
      refName: tag || refName,
      runNumber,
      baseVersion,
    });
    console.log(`tag=${tag}\nversion=${version}\nprerelease=${prerelease}`);
  } catch (error) {
    console.error(`::error::${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}
