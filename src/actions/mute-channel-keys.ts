import { createMuteKeys, type MuteFailure, type MuteKeys } from "./mute-keys";
import { parseMuteChannelSettings, type MuteChannelSettings } from "./mute-channel-settings";
import type { X32Clients } from "./x32-clients";

export type MuteChannelFailure = MuteFailure<MuteChannelSettings>;

export function createMuteChannelKeys(
  clients: X32Clients,
  reportFailure: (failure: MuteChannelFailure) => void,
): MuteKeys {
  return createMuteKeys(
    {
      parseSettings: parseMuteChannelSettings,
      addressOf: ({ strip }) => `${strip}/mix/on`,
      mutedValue: 0,
    },
    clients,
    reportFailure,
  );
}
