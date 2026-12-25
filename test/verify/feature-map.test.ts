import { describe, expect, it } from "bun:test";
import { listUnder, readFeatureFile, unverifiedHeadings } from "../../verify/feature-map";
import { features } from "../../verify/journeys";

describe.each(features)("the feature file of $name", ({ name, journeys }) => {
  const markdown = readFeatureFile(name);

  it("lists each journey of the harness", () => {
    const ids = listUnder("Sub-features", markdown).map((item) => item.split("`")[1]);
    expect(ids).toEqual(journeys.map(({ id }) => id));
  });

  it("gives the command of each journey", () => {
    for (const { id } of journeys) {
      expect(markdown).toContain(`\`bun run verify -- ${name}/${id}\``);
    }
  });

  it.each(unverifiedHeadings)("has a list under %s", (heading) => {
    expect(listUnder(heading, markdown)).not.toBeEmpty();
  });
});

describe("listUnder", () => {
  it("stops at the next heading", () => {
    expect(listUnder("First", "## First\n\n- one\n- two\n\n## Second\n\n- three\n")).toEqual([
      "one",
      "two",
    ]);
  });

  it("rejects a heading that the file does not have", () => {
    expect(() => listUnder("Third", "## First\n")).toThrow('no heading "Third"');
  });
});
