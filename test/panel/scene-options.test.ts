import { describe, expect, it } from "bun:test";
import { moveSceneOptions, requiredSceneOptions } from "../../src/panel/scene-options";

const scenes = ["preach", "black"];
const preach = { value: "preach", label: "preach", isDisabled: false };
const black = { value: "black", label: "black", isDisabled: false };
const noMoveScene = { value: "", label: "No move scene", isDisabled: false };

describe("requiredSceneOptions", () => {
  it("lists the scenes of OBS", () => {
    expect(requiredSceneOptions(scenes, "preach")).toEqual([preach, black]);
  });

  it("asks for a scene when the key has none", () => {
    expect(requiredSceneOptions(scenes, "")).toEqual([
      { value: "", label: "Select a scene", isDisabled: true },
      preach,
      black,
    ]);
  });

  it("keeps and marks a saved scene that OBS does not have", () => {
    expect(requiredSceneOptions(scenes, "sermon")).toEqual([
      { value: "sermon", label: "sermon (not in OBS)", isDisabled: true },
      preach,
      black,
    ]);
  });

  it("keeps a saved scene with no mark while the list is unknown", () => {
    expect(requiredSceneOptions(undefined, "preach")).toEqual([preach]);
  });
});

describe("moveSceneOptions", () => {
  it.each(["", "black"])("offers the empty choice first with %j saved", (saved) => {
    expect(moveSceneOptions(scenes, saved)).toEqual([noMoveScene, preach, black]);
  });

  it("keeps and marks a saved scene that OBS does not have", () => {
    expect(moveSceneOptions(scenes, "dark")).toEqual([
      noMoveScene,
      { value: "dark", label: "dark (not in OBS)", isDisabled: true },
      preach,
      black,
    ]);
  });
});
