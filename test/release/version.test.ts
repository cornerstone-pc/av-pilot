import { describe, expect, it } from "bun:test";
import { releaseVersion } from "../../release/version";

const build = { runNumber: "57", baseVersion: "0.1.0" };

describe("releaseVersion", () => {
  it.each([
    ["v0.1.0", { version: "0.1.0.0", prerelease: false }],
    ["v10.20.30", { version: "10.20.30.0", prerelease: false }],
    ["v0.1.0-alpha.7", { version: "0.1.0.7", prerelease: true }],
    ["v0.1.0-beta.7", { version: "0.1.0.7", prerelease: true }],
    ["main", { version: "0.1.0.57", prerelease: true }],
  ])("maps %s to %j", (refName, release) => {
    expect(releaseVersion({ refName, ...build })).toEqual(release);
  });

  it.each([
    "v1",
    "v0.1",
    "0.1.0",
    "v0.1.0-rc.1",
    "v0.1.0-alpha",
    "v01.0.0",
    "v0.1.0-alpha.01",
    "fix-release-canary",
  ])("rejects %s", (refName) => {
    expect(() => releaseVersion({ refName, ...build })).toThrow(
      `The ref ${refName} is not main, vX.Y.Z, vX.Y.Z-alpha.N, or vX.Y.Z-beta.N.`,
    );
  });
});
