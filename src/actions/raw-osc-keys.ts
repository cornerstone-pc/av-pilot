import type { InvalidSettings } from "./parse-settings";
import { parseRawOscSettings, type RawOscSettings } from "./raw-osc-settings";
import {
  createX32Clients,
  type OpenX32Client,
  type X32Client,
  type X32Profile,
} from "./x32-clients";

export type KeyPort = { showOk: () => void; showAlert: () => void };

type SendResult = Awaited<ReturnType<X32Client["send"]>>;

type RawOscError =
  InvalidSettings | Extract<SendResult, { ok: false }>["error"] | { kind: "unknown-device" };

type RawOscResult = { ok: true } | { ok: false; error: RawOscError };

export type RawOscFailure = { error: RawOscError; settings?: RawOscSettings };

export function createRawOscKeys(
  openClient: OpenX32Client,
  reportFailure: (failure: RawOscFailure) => void,
) {
  const clients = createX32Clients(openClient);

  async function send({ device, address, args }: RawOscSettings): Promise<RawOscResult> {
    const client = clients.get(device);
    return client
      ? await client.send({ address, args })
      : { ok: false, error: { kind: "unknown-device" } };
  }

  return {
    setProfiles: (profiles: X32Profile[]): void => clients.setProfiles(profiles),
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
