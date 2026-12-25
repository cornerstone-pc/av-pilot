import { expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";

const plugin = join(import.meta.dirname, "../com.cornerstone-pc.av-pilot.sdPlugin");

test("the manifest names a category icon that has both image sizes", () => {
  const manifest = z
    .object({ CategoryIcon: z.string() })
    .parse(JSON.parse(readFileSync(join(plugin, "manifest.json"), "utf8")));

  expect(existsSync(join(plugin, `${manifest.CategoryIcon}.png`))).toBe(true);
  expect(existsSync(join(plugin, `${manifest.CategoryIcon}@2x.png`))).toBe(true);
});
