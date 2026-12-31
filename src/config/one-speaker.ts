import {
  storedSettingsSchema,
  type SpeakerGroups,
  type StoredSettings,
  type WithSettings,
} from "./stored-settings";

export type OneSpeaker = ReturnType<typeof createOneSpeaker>;

export function createOneSpeaker(withSettings: WithSettings, nameOf: (device: string) => string) {
  function groupsOf(
    { oneSpeaker = {} }: StoredSettings,
    device: string,
  ): SpeakerGroups | undefined {
    return Object.entries(oneSpeaker).find(([name]) => nameOf(name) === nameOf(device))?.[1];
  }

  async function read(device: string): Promise<SpeakerGroups | undefined> {
    const settings = await withSettings(({ readSettings }) => readSettings());
    return groupsOf(storedSettingsSchema.parse(settings), device);
  }

  async function update(
    device: string,
    chooseGroups: (current: SpeakerGroups | undefined) => SpeakerGroups | undefined,
  ): Promise<void> {
    await withSettings(async ({ readSettings, writeSettings }) => {
      const settings = storedSettingsSchema.parse(await readSettings());
      const current = groupsOf(settings, device);
      const groups = chooseGroups(current);
      if (groups === current) {
        return;
      }
      const others = Object.entries(settings.oneSpeaker ?? {}).filter(
        ([name]) => nameOf(name) !== nameOf(device),
      );
      await writeSettings({
        ...settings,
        oneSpeaker: {
          ...Object.fromEntries(others),
          ...(groups === undefined ? {} : { [nameOf(device)]: groups }),
        },
      });
    });
  }

  return {
    read,
    toggle: (device: string, groups: SpeakerGroups): Promise<void> =>
      update(device, (current) => (current === undefined ? groups : undefined)),
    changeGroups: (device: string, groups: SpeakerGroups): Promise<void> =>
      update(device, (current) => (current === undefined ? undefined : groups)),
  };
}
