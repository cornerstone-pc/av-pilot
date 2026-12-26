import { expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";

const plugin = join(import.meta.dirname, "../com.cornerstone-pc.av-pilot.sdPlugin");

function hasBothImageSizes(image: string): boolean {
  return ["", "@2x"].every((size) => existsSync(join(plugin, `${image}${size}.png`)));
}

test("the manifest names a category icon that has both image sizes", () => {
  const manifest = z
    .object({ CategoryIcon: z.string() })
    .parse(JSON.parse(readFileSync(join(plugin, "manifest.json"), "utf8")));

  expect(hasBothImageSizes(manifest.CategoryIcon)).toBe(true);
});

test("the Mute Channel action names images that have both image sizes", () => {
  const { Actions } = z
    .object({
      Actions: z.array(
        z.object({
          UUID: z.string(),
          Icon: z.string(),
          States: z.array(z.object({ Image: z.string() })),
        }),
      ),
    })
    .parse(JSON.parse(readFileSync(join(plugin, "manifest.json"), "utf8")));
  const action = Actions.find(({ UUID }) => UUID === "com.cornerstone-pc.av-pilot.mute-channel");
  const images = action ? [action.Icon, ...action.States.map(({ Image }) => Image)] : [];

  expect(images).toHaveLength(3);
  expect(images.filter((image) => !hasBothImageSizes(image))).toEqual([]);
});
