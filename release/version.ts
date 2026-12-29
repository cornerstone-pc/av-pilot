import { version as baseVersion } from "../package.json";

type Build = { refName: string; runNumber: string; baseVersion: string };
type Release = { version: string; prerelease: boolean };

const releaseTag =
  /^v((?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*))(?:-(?:alpha|beta)\.(0|[1-9]\d*))?$/;

export function releaseVersion({ refName, runNumber, baseVersion }: Build): Release {
  if (refName === "main") {
    return { version: `${baseVersion}.${runNumber}`, prerelease: true };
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
  const { GITHUB_REF_NAME: refName = "", GITHUB_RUN_NUMBER: runNumber = "" } = process.env;
  try {
    const { version, prerelease } = releaseVersion({ refName, runNumber, baseVersion });
    console.log(`version=${version}\nprerelease=${prerelease}`);
  } catch (error) {
    console.error(`::error::${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}
