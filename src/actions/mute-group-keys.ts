import type { OscMessage } from "../devices/x32";
import {
  parseMuteGroupSettings,
  type MuteGroupSettings,
  type MuteGroupSettingsResult,
} from "./mute-group-settings";
import {
  createX32Clients,
  type OpenX32Client,
  type X32Client,
  type X32Profile,
} from "./x32-clients";

export type MuteState = 0 | 1;

export type KeyPort = { setState: (state: MuteState) => void; showAlert: () => void };

type MuteGroupKey = { port: KeyPort; parsed: MuteGroupSettingsResult };

type FailedQuery = Extract<Awaited<ReturnType<X32Client["query"]>>, { ok: false }>;

type MuteGroupError =
  | Extract<MuteGroupSettingsResult, { ok: false }>["error"]
  | FailedQuery["error"]
  | { kind: "unknown-device" }
  | { kind: "unexpected-reply" };

type StateResult = { ok: true; state: MuteState } | { ok: false; error: MuteGroupError };

type MuteGroupOperation = (client: X32Client, settings: MuteGroupSettings) => Promise<StateResult>;

export type MuteGroupFailure = { error: MuteGroupError; settings?: MuteGroupSettings };

export function toMuteState(args: OscMessage["args"]): MuteState | undefined {
  const [argument] = args;
  if (argument?.type !== "i" || (argument.value !== 0 && argument.value !== 1)) {
    return undefined;
  }
  return argument.value;
}

export function oppositeState(state: MuteState): MuteState {
  return state === 0 ? 1 : 0;
}

function muteGroupAddress(group: number): string {
  return `/config/mute/${group}`;
}

async function readState(client: X32Client, { group }: MuteGroupSettings): Promise<StateResult> {
  const reply = await client.query(muteGroupAddress(group));
  if (!reply.ok) {
    return reply;
  }
  const state = toMuteState(reply.args);
  return state === undefined
    ? { ok: false, error: { kind: "unexpected-reply" } }
    : { ok: true, state };
}

async function chooseState(client: X32Client, settings: MuteGroupSettings): Promise<StateResult> {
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

async function sendState(client: X32Client, settings: MuteGroupSettings): Promise<StateResult> {
  const chosen = await chooseState(client, settings);
  if (!chosen.ok) {
    return chosen;
  }
  const sent = await client.send({
    address: muteGroupAddress(settings.group),
    args: [{ type: "i", value: chosen.state }],
  });
  return sent.ok ? await readState(client, settings) : sent;
}

export function createMuteGroupKeys(
  openClient: OpenX32Client,
  reportFailure: (failure: MuteGroupFailure) => void,
) {
  const keys = new Map<string, MuteGroupKey>();
  const clients = createX32Clients(openClient, showChange);
  let areProfilesLoaded = false;

  function showChange(device: string, { address, args }: OscMessage): void {
    const state = toMuteState(args);
    if (state === undefined) {
      return;
    }
    for (const { port, parsed } of keys.values()) {
      if (
        parsed.ok &&
        parsed.settings.device === device &&
        muteGroupAddress(parsed.settings.group) === address
      ) {
        port.setState(state);
      }
    }
  }

  async function run({ port, parsed }: MuteGroupKey, operation: MuteGroupOperation): Promise<void> {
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
      const key = { port, parsed: parseMuteGroupSettings(settings) };
      keys.set(id, key);
      if (areProfilesLoaded) {
        await run(key, readState);
      }
    },
    hide(id: string): void {
      keys.delete(id);
    },
    async press(port: KeyPort, settings: unknown): Promise<void> {
      await run({ port, parsed: parseMuteGroupSettings(settings) }, sendState);
    },
    async setProfiles(profiles: X32Profile[]): Promise<void> {
      areProfilesLoaded = true;
      clients.setProfiles(profiles);
      await Promise.all(Array.from(keys.values(), (key) => run(key, readState)));
    },
  };
}
