import { faderLevelFromDb } from "../devices/x32";
import { parseFadeFaderSettings, type FadeFaderSettings } from "./fade-fader-settings";
import type { InvalidSettings } from "./parse-settings";
import type { X32Client, X32Clients } from "./x32-clients";

export type KeyPort = { showOk: () => void; showAlert: () => void };

type FadeResult = Awaited<ReturnType<X32Client["rampFader"]>>;

type FadeError =
  InvalidSettings | Extract<FadeResult, { ok: false }>["error"] | { kind: "unknown-device" };

export type FadeFaderKeys = ReturnType<typeof createFadeFaderKeys>;

export type FadeFaderFailure = { error: FadeError; settings?: FadeFaderSettings };

export function createFadeFaderKeys(
  clients: X32Clients,
  reportFailure: (failure: FadeFaderFailure) => void,
) {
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
