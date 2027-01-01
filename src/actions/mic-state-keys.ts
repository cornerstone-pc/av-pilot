import type { OneSpeaker } from "../config/one-speaker";
import { createQueue } from "../config/queue";
import type { SpeakerGroups } from "../config/stored-settings";
import { toMuteState, type MuteState } from "./mute-keys";
import { parseMicStateSettings, type MicStateSettings } from "./mic-state-settings";
import type { InvalidSettings } from "./parse-settings";
import type { X32Client, X32Clients } from "./x32-clients";

export type KeyPort = { showOk: () => void; showAlert: () => void };

type FailedQuery = Extract<Awaited<ReturnType<X32Client["query"]>>, { ok: false }>;

type MicStateError =
  | InvalidSettings
  | FailedQuery["error"]
  | { kind: "unknown-device" }
  | { kind: "wrong-state"; address: string };

type MicStateResult = { ok: true } | { ok: false; error: MicStateError };

type GroupChange = { address: string; state: MuteState };

export type MicStateKeys = ReturnType<typeof createMicStateKeys>;

export type MicStateFailure = { error: MicStateError; settings?: MicStateSettings };

function useOneSpeaker(
  groups: MicStateSettings["groups"],
  { notInUse, inUse }: SpeakerGroups,
): MicStateSettings["groups"] {
  if (groups[notInUse - 1] !== "unmute") {
    return groups;
  }
  return groups.map((choice, index) => {
    switch (index + 1) {
      case notInUse:
        return "mute";
      case inUse:
        return "unmute";
      default:
        return choice;
    }
  });
}

function listMutesThenUnmutes(groups: MicStateSettings["groups"]): GroupChange[] {
  const changes = groups.flatMap<GroupChange>((choice, index) =>
    choice === "keep"
      ? []
      : [{ address: `/config/mute/${index + 1}`, state: choice === "mute" ? 1 : 0 }],
  );
  return [
    ...changes.filter(({ state }) => state === 1),
    ...changes.filter(({ state }) => state === 0),
  ];
}

async function checkGroup(
  client: X32Client,
  { address, state }: GroupChange,
): Promise<MicStateResult> {
  const reply = await client.query(address);
  if (!reply.ok) {
    return reply;
  }
  return toMuteState(reply.args, 1) === state
    ? { ok: true }
    : { ok: false, error: { kind: "wrong-state", address } };
}

export function createMicStateKeys(
  clients: X32Clients,
  oneSpeaker: Pick<OneSpeaker, "read">,
  reportFailure: (failure: MicStateFailure) => void,
) {
  const pressQueues = new Map<string, ReturnType<typeof createQueue>>();

  function pressQueueOf(device: string): ReturnType<typeof createQueue> {
    const name = clients.nameOf(device);
    const queue = pressQueues.get(name) ?? createQueue();
    pressQueues.set(name, queue);
    return queue;
  }

  async function setGroups({ device, groups }: MicStateSettings): Promise<MicStateResult> {
    const client = clients.get(device);
    if (!client) {
      return { ok: false, error: { kind: "unknown-device" } };
    }
    const speakerGroups = await oneSpeaker.read(device);
    const changes = listMutesThenUnmutes(
      speakerGroups === undefined ? groups : useOneSpeaker(groups, speakerGroups),
    );
    for (const { address, state } of changes) {
      const sent = await client.send({ address, args: [{ type: "i", value: state }] });
      if (!sent.ok) {
        return sent;
      }
    }
    const checks = await Promise.all(changes.map((change) => checkGroup(client, change)));
    return checks.find(({ ok }) => !ok) ?? { ok: true };
  }

  return {
    async press(port: KeyPort, settings: unknown): Promise<void> {
      const parsed = parseMicStateSettings(settings);
      const result = parsed.ok
        ? await pressQueueOf(parsed.settings.device)(() => setGroups(parsed.settings))
        : parsed;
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
