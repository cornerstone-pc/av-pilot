import { faderLevelFromDb } from "../devices/x32";
import { parseFadeFaderSettings, type FadeFaderSettings } from "./fade-fader-settings";
import type { InvalidSettings } from "./parse-settings";
import {
  createX32Clients,
  type OpenX32Client,
  type X32Client,
  type X32Profile,
} from "./x32-clients";

export type KeyPort = { showOk: () => void; showAlert: () => void };

type FadeResult = Awaited<ReturnType<X32Client["rampFader"]>>;

type FadeError =
  InvalidSettings | Extract<FadeResult, { ok: false }>["error"] | { kind: "unknown-device" };

export type FadeFaderFailure = { error: FadeError; settings?: FadeFaderSettings };

export function createFadeFaderKeys(
  openClient: OpenX32Client,
  reportFailure: (failure: FadeFaderFailure) => void,
) {
  const clients = createX32Clients(openClient);

  async function fade(port: KeyPort, settings: FadeFaderSettings): Promise<void> {
    const client = clients.get(settings.device);
    const result = client
      ? await client.rampFader({
          address: `${settings.strip}/mix/fader`,
          level: faderLevelFromDb(settings.levelDb),
          durationMs: settings.durationSeconds * 1000,
          onStart: port.showOk,
        })
      : ({ ok: false, error: { kind: "unknown-device" } } as const);
    if (!result.ok && result.error.kind !== "canceled") {
      port.showAlert();
      reportFailure({ error: result.error, settings });
    }
  }

  return {
    setProfiles: (profiles: X32Profile[]): void => clients.setProfiles(profiles),
    press(port: KeyPort, settings: unknown): void {
      const parsed = parseFadeFaderSettings(settings);
      if (parsed.ok) {
        void fade(port, parsed.settings);
        return;
      }
      port.showAlert();
      reportFailure({ error: parsed.error });
    },
  };
}
