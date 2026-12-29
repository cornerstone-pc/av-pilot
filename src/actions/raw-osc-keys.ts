import type { InvalidSettings } from "./parse-settings";
import { parseRawOscSettings, type RawOscSettings } from "./raw-osc-settings";
import type { X32Client, X32Clients } from "./x32-clients";

export type KeyPort = { showOk: () => void; showAlert: () => void };

type SendResult = Awaited<ReturnType<X32Client["send"]>>;

type RawOscError =
  InvalidSettings | Extract<SendResult, { ok: false }>["error"] | { kind: "unknown-device" };

type RawOscResult = { ok: true } | { ok: false; error: RawOscError };

export type RawOscKeys = ReturnType<typeof createRawOscKeys>;

export type RawOscFailure = { error: RawOscError; settings?: RawOscSettings };

export function createRawOscKeys(
  clients: X32Clients,
  reportFailure: (failure: RawOscFailure) => void,
) {
  async function send({ device, address, args }: RawOscSettings): Promise<RawOscResult> {
    const client = clients.get(device);
    if (!client) {
      return { ok: false, error: { kind: "unknown-device" } };
    }
    const sent = await client.send({ address, args });
    if (sent.ok && args.length > 0) {
      clients.readShownAddresses(device);
    }
    return sent;
  }

  return {
    async press(port: KeyPort, settings: unknown): Promise<void> {
      const parsed = parseRawOscSettings(settings);
      const result = parsed.ok ? await send(parsed.settings) : parsed;
      if (result.ok) {
        port.showOk();
        return;
      }
      port.showAlert();
      reportFailure({
        error: result.error,
        settings: parsed.ok ? parsed.settings : undefined,
      });
    },
  };
}
