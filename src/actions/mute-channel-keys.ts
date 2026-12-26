import { createMuteKeys, type MuteFailure, type MuteKeys } from "./mute-keys";
import { parseMuteChannelSettings, type MuteChannelSettings } from "./mute-channel-settings";
import type { OpenX32Client } from "./x32-clients";

export type MuteChannelFailure = MuteFailure<MuteChannelSettings>;

export function createMuteChannelKeys(
  openClient: OpenX32Client,
  reportFailure: (failure: MuteChannelFailure) => void,
): MuteKeys {
  return createMuteKeys(
    {
      parseSettings: parseMuteChannelSettings,
      addressOf: ({ strip }) => `${strip}/mix/on`,
      mutedValue: 0,
    },
    openClient,
    reportFailure,
  );
}
