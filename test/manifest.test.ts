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

test.each([
  ["mute-group", "Group Mute"],
  ["mute-channel", "Channel Mute"],
  ["recall-preset", "Camera: Go to Preset"],
  ["save-preset", "Camera: Save Preset"],
  ["one-speaker", "One Speaker"],
])("the action %s has the name %s", (id, name) => {
  const { Actions } = z
    .object({ Actions: z.array(z.object({ UUID: z.string(), Name: z.string() })) })
    .parse(JSON.parse(readFileSync(join(plugin, "manifest.json"), "utf8")));

  expect(Actions.find(({ UUID }) => UUID === `com.cornerstone-pc.av-pilot.${id}`)?.Name).toBe(name);
});

test.each([
  ["Group Mute", "mute-group", 2],
  ["Channel Mute", "mute-channel", 2],
  ["Fade Fader", "fade-fader", 2],
  ["Raw OSC", "raw-osc", 2],
  ["Play at Timestamp", "play-at-timestamp", 2],
  ["Play or Pause", "play-pause", 2],
  ["Recorder", "recorder", 2],
  ["Mic State", "mic-state", 2],
  ["One Speaker", "one-speaker", 2],
  ["Stream View", "stream-view", 2],
])("the %s action names images that have both image sizes", (_name, id, imageCount) => {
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
  const action = Actions.find(({ UUID }) => UUID === `com.cornerstone-pc.av-pilot.${id}`);
  const images = action ? [action.Icon, ...action.States.map(({ Image }) => Image)] : [];

  expect(images).toHaveLength(imageCount);
  expect(images.filter((image) => !hasBothImageSizes(image))).toEqual([]);
});

test.each([
  ["mute-group", "live"],
  ["mute-group", "muted"],
  ["mute-channel", "live"],
  ["mute-channel", "muted"],
  ["recorder", "idle"],
  ["recorder", "recording"],
  ["one-speaker", "off"],
  ["one-speaker", "on"],
])("the action %s has both sizes of the image %s", (id, image) => {
  expect(hasBothImageSizes(`imgs/actions/${id}/${image}`)).toBe(true);
});
