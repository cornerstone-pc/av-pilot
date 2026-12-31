import type { OscMessage } from "../devices/x32";
import type { MuteMode } from "./mute-mode";
import type { InvalidSettings, SettingsResult } from "./parse-settings";
import type { X32Client, X32Clients } from "./x32-clients";

export type MuteState = 0 | 1;

export type KeyPort = { setState: (state: MuteState) => void; showAlert: () => void };

type MuteSettings = { device: string; mode: MuteMode };

type SwitchValue = 0 | 1;

type MuteSwitch<Settings extends MuteSettings> = {
  parseSettings: (settings: unknown) => SettingsResult<Settings>;
  addressOf: (settings: Settings) => string;
  mutedValue: SwitchValue;
};

type MuteKey<Settings> = { port: KeyPort; parsed: SettingsResult<Settings> };

type FailedQuery = Extract<Awaited<ReturnType<X32Client["query"]>>, { ok: false }>;

type MuteError =
  | InvalidSettings
  | FailedQuery["error"]
  | { kind: "unknown-device" }
  | { kind: "unexpected-reply" };

type StateResult = { ok: true; state: MuteState } | { ok: false; error: MuteError };

type MuteOperation<Settings> = (client: X32Client, settings: Settings) => Promise<StateResult>;

export type MuteFailure<Settings> = { error: MuteError; settings?: Settings };

export type MuteKeys = ReturnType<typeof createMuteKeys>;

export function toMuteState(
  args: OscMessage["args"],
  mutedValue: SwitchValue,
): MuteState | undefined {
  const [argument] = args;
  if (argument?.type !== "i" || (argument.value !== 0 && argument.value !== 1)) {
    return undefined;
  }
  return argument.value === mutedValue ? 1 : 0;
}

export function oppositeState(state: MuteState): MuteState {
  return state === 0 ? 1 : 0;
}

export function createMuteKeys<Settings extends MuteSettings>(
  { parseSettings, addressOf, mutedValue }: MuteSwitch<Settings>,
  clients: X32Clients,
  reportFailure: (failure: MuteFailure<Settings>) => void,
) {
  const keys = new Map<string, MuteKey<Settings>>();
  let areProfilesLoaded = false;
  clients.addListener({ showChange, shownAddresses });

  function shownAddresses(device: string): string[] {
    return Array.from(keys.values()).flatMap(({ parsed }) =>
      parsed.ok && clients.nameOf(parsed.settings.device) === device
        ? [addressOf(parsed.settings)]
        : [],
    );
  }

  async function readState(client: X32Client, settings: Settings): Promise<StateResult> {
    const reply = await client.query(addressOf(settings));
    if (!reply.ok) {
      return reply;
    }
    const state = toMuteState(reply.args, mutedValue);
    return state === undefined
      ? { ok: false, error: { kind: "unexpected-reply" } }
      : { ok: true, state };
  }

  async function chooseState(client: X32Client, settings: Settings): Promise<StateResult> {
    switch (settings.mode) {
      case "mute":
        return { ok: true, state: 1 };
      case "unmute":
        return { ok: true, state: 0 };
      case "toggle": {
        const current = await readState(client, settings);
        return current.ok ? { ok: true, state: oppositeState(current.state) } : current;
      }
    }
  }

  async function sendState(client: X32Client, settings: Settings): Promise<StateResult> {
    const chosen = await chooseState(client, settings);
    if (!chosen.ok) {
      return chosen;
    }
    const value = chosen.state === 1 ? mutedValue : 1 - mutedValue;
    const sent = await client.send({
      address: addressOf(settings),
      args: [{ type: "i", value }],
    });
    return sent.ok ? await readState(client, settings) : sent;
  }

  function showChange(device: string, { address, args }: OscMessage): void {
    const state = toMuteState(args, mutedValue);
    if (state === undefined) {
      return;
    }
    for (const { port, parsed } of keys.values()) {
      if (
        parsed.ok &&
        clients.nameOf(parsed.settings.device) === device &&
        addressOf(parsed.settings) === address
      ) {
        port.setState(state);
      }
    }
  }

  async function run(
    { port, parsed }: MuteKey<Settings>,
    operation: MuteOperation<Settings>,
  ): Promise<void> {
    if (!parsed.ok) {
      port.showAlert();
      reportFailure({ error: parsed.error });
      return;
    }
    const { settings } = parsed;
    const client = clients.get(settings.device);
    const result: StateResult = client
      ? await operation(client, settings)
      : { ok: false, error: { kind: "unknown-device" } };
    if (!result.ok) {
      port.showAlert();
      reportFailure({ error: result.error, settings });
    }
  }

  return {
    async show(id: string, port: KeyPort, settings: unknown): Promise<void> {
      const key = { port, parsed: parseSettings(settings) };
      keys.set(id, key);
      if (areProfilesLoaded) {
        await run(key, readState);
      }
    },
    hide(id: string): void {
      keys.delete(id);
    },
    async press(port: KeyPort, settings: unknown): Promise<void> {
      await run({ port, parsed: parseSettings(settings) }, sendState);
    },
    async readConsoles(): Promise<void> {
      areProfilesLoaded = true;
      await Promise.all(Array.from(keys.values(), (key) => run(key, readState)));
    },
  };
}
