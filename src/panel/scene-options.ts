type SceneOption = { value: string; label: string; isDisabled: boolean };

function sceneOptions(scenes: string[] | undefined, savedScene: string): SceneOption[] {
  const options = (scenes ?? []).map((name) => ({ value: name, label: name, isDisabled: false }));
  if (savedScene === "" || scenes?.includes(savedScene)) {
    return options;
  }
  const savedOption =
    scenes === undefined
      ? { value: savedScene, label: savedScene, isDisabled: false }
      : { value: savedScene, label: `${savedScene} (not in OBS)`, isDisabled: true };
  return [savedOption, ...options];
}

export function requiredSceneOptions(
  scenes: string[] | undefined,
  savedScene: string,
): SceneOption[] {
  const options = sceneOptions(scenes, savedScene);
  return savedScene === ""
    ? [{ value: "", label: "Select a scene", isDisabled: true }, ...options]
    : options;
}

export function coverSceneOptions(scenes: string[] | undefined, savedScene: string): SceneOption[] {
  return [
    { value: "", label: "No cover scene", isDisabled: false },
    ...sceneOptions(scenes, savedScene),
  ];
}
