import { createMuteKeys, type MuteFailure, type MuteKeys } from "./mute-keys";
import { parseMuteGroupSettings, type MuteGroupSettings } from "./mute-group-settings";
import type { OpenX32Client } from "./x32-clients";

export type MuteGroupFailure = MuteFailure<MuteGroupSettings>;

export function createMuteGroupKeys(
  openClient: OpenX32Client,
  reportFailure: (failure: MuteGroupFailure) => void,
): MuteKeys {
  return createMuteKeys(
    {
      parseSettings: parseMuteGroupSettings,
      addressOf: ({ group }) => `/config/mute/${group}`,
      mutedValue: 1,
    },
    openClient,
    reportFailure,
  );
}
