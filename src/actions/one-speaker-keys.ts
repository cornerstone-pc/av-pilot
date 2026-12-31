import type { OneSpeaker } from "../config/one-speaker";
import { parseOneSpeakerSettings, type OneSpeakerSettings } from "./one-speaker-settings";
import type { InvalidSettings, SettingsResult } from "./parse-settings";
import type { X32Clients } from "./x32-clients";

export type KeyPort = { showSwitch: (isOn: boolean) => void; showAlert: () => void };

type OneSpeakerKey = { port: KeyPort; parsed: SettingsResult<OneSpeakerSettings> };

type OneSpeakerError = InvalidSettings | { kind: "unknown-device" } | { kind: "same-group" };

export type OneSpeakerFailure = { error: OneSpeakerError; settings?: OneSpeakerSettings };

export type OneSpeakerKeys = ReturnType<typeof createOneSpeakerKeys>;

function hasTwoGroups({ groups }: OneSpeakerSettings): boolean {
  return groups.notInUse !== groups.inUse;
}

export function createOneSpeakerKeys(
  clients: X32Clients,
  oneSpeaker: OneSpeaker,
  reportFailure: (failure: OneSpeakerFailure) => void,
) {
  const keys = new Map<string, OneSpeakerKey>();

  async function showSwitch({ port, parsed }: OneSpeakerKey): Promise<void> {
    if (parsed.ok) {
      port.showSwitch((await oneSpeaker.read(parsed.settings.device)) !== undefined);
    }
  }

  async function showKeys(): Promise<void> {
    await Promise.all(Array.from(keys.values(), showSwitch));
  }

  async function show(id: string, port: KeyPort, settings: unknown): Promise<void> {
    const key = { port, parsed: parseOneSpeakerSettings(settings) };
    keys.set(id, key);
    await showSwitch(key);
  }

  function findFailure(settings: OneSpeakerSettings): OneSpeakerFailure | undefined {
    if (clients.get(settings.device) === undefined) {
      return { error: { kind: "unknown-device" }, settings };
    }
    return hasTwoGroups(settings) ? undefined : { error: { kind: "same-group" }, settings };
  }

  return {
    show,
    showKeys,
    hide(id: string): void {
      keys.delete(id);
    },
    async change(id: string, port: KeyPort, settings: unknown): Promise<void> {
      const parsed = parseOneSpeakerSettings(settings);
      if (parsed.ok && hasTwoGroups(parsed.settings)) {
        await oneSpeaker.changeGroups(parsed.settings.device, parsed.settings.groups);
      }
      await show(id, port, settings);
    },
    async press(port: KeyPort, settings: unknown): Promise<void> {
      const parsed = parseOneSpeakerSettings(settings);
      const failure = parsed.ok ? findFailure(parsed.settings) : { error: parsed.error };
      if (failure !== undefined) {
        port.showAlert();
        reportFailure(failure);
      } else if (parsed.ok) {
        await oneSpeaker.toggle(parsed.settings.device, parsed.settings.groups);
        await showKeys();
      }
    },
  };
}
