import { createMuteKeys, type MuteFailure, type MuteKeys } from "./mute-keys";
import { parseMuteGroupSettings, type MuteGroupSettings } from "./mute-group-settings";
import type { X32Clients } from "./x32-clients";

export type MuteGroupFailure = MuteFailure<MuteGroupSettings>;

export function createMuteGroupKeys(
  clients: X32Clients,
  reportFailure: (failure: MuteGroupFailure) => void,
): MuteKeys {
  return createMuteKeys(
    {
      parseSettings: parseMuteGroupSettings,
      addressOf: ({ group }) => `/config/mute/${group}`,
      mutedValue: 1,
    },
    clients,
    reportFailure,
  );
}
