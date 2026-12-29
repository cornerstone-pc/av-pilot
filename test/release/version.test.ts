import { describe, expect, it } from "bun:test";
import { nextTag, releaseVersion } from "../../release/version";

const build = { runNumber: "57", baseVersion: "0.1.0" };

describe("releaseVersion", () => {
  it.each([
    ["v0.1.0", { version: "0.1.0.0", prerelease: false }],
    ["v10.20.30", { version: "10.20.30.0", prerelease: false }],
    ["v0.1.0-alpha.7", { version: "0.1.0.7", prerelease: true }],
    ["v0.1.0-beta.7", { version: "0.1.0.7", prerelease: true }],
    ["main", { version: "0.1.0.1057", prerelease: true }],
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

describe("nextTag", () => {
  it.each([
    ["official", [], "v0.1.0"],
    ["official", ["v0.1.0-alpha.1", "v0.0.9"], "v0.1.0"],
    ["alpha", [], "v0.1.0-alpha.1"],
    ["beta", [], "v0.1.0-beta.1"],
    ["beta", ["v0.1.0-alpha.1", "v0.1.0-alpha.2"], "v0.1.0-beta.3"],
    ["alpha", ["v0.1.0-alpha.1", "v0.1.0-beta.2"], "v0.1.0-alpha.3"],
    ["alpha", ["v0.1.0-alpha.10", "v0.1.0-alpha.9"], "v0.1.0-alpha.11"],
    [
      "alpha",
      ["canary", "v0.2.0", "v0.2.0-alpha.8", "v0.1.0-rc.9", "v0.1.0-beta", "0.1.0-beta.7"],
      "v0.1.0-alpha.1",
    ],
  ])("maps %s with the tags %j to %s", (kind, tags, tag) => {
    expect(nextTag({ kind, baseVersion: "0.1.0", tags })).toBe(tag);
  });

  it.each(["alpha", "beta", "official"])("rejects %s when the official tag exists", (kind) => {
    expect(() => nextTag({ kind, baseVersion: "0.1.0", tags: ["v0.1.0"] })).toThrow(
      "The tag v0.1.0 exists. Raise the version in package.json.",
    );
  });

  it.each(["", "canary", "rc"])("rejects the kind %j", (kind) => {
    expect(() => nextTag({ kind, baseVersion: "0.1.0", tags: [] })).toThrow(
      `The kind "${kind}" is not alpha, beta, or official.`,
    );
  });
});
