import { setTimeout as delay } from "node:timers/promises";
import { createQueue } from "../config/queue";
import type { OscMessage } from "../devices/x32";
import type { InvalidSettings, SettingsResult } from "./parse-settings";
import { parseRecorderSettings, type RecorderSettings } from "./recorder-settings";
import type { X32Client, X32Clients } from "./x32-clients";

export type RecorderImage = 0 | 1;

export type KeyPort = {
  setState: (state: RecorderImage) => void;
  setTitle: (title?: string) => void;
  showAlert: () => void;
};

type RecorderKey = { port: KeyPort; parsed: SettingsResult<RecorderSettings> };

type FailedQuery = Extract<Awaited<ReturnType<X32Client["query"]>>, { ok: false }>;

type RecorderError =
  | InvalidSettings
  | FailedQuery["error"]
  | { kind: "unknown-device" }
  | { kind: "unexpected-reply" }
  | { kind: "no-usb-stick" }
  | { kind: "not-recording" }
  | { kind: "not-stopped" };

type Failure = { ok: false; error: RecorderError };

type NumberResult = { ok: true; value: number } | Failure;

type RecorderResult = { ok: true } | Failure;

type RecorderOperation = (client: X32Client, settings: RecorderSettings) => Promise<RecorderResult>;

export type RecorderKeys = ReturnType<typeof createRecorderKeys>;

export type RecorderFailure = { error: RecorderError; settings?: RecorderSettings };

type RecorderKeysOptions = {
  clients: X32Clients;
  reportFailure: (failure: RecorderFailure) => void;
  wait?: (ms: number) => Promise<void>;
};

const tapeStateAddress = "/-stat/tape/state";
const elapsedAddress = "/-stat/tape/etime";
const usbMountedAddress = "/-stat/usbmounted";
const tapeStates = { stop: 0, pauseRecord: 3, record: 4 } as const;

type TapeTarget = typeof tapeStates.stop | typeof tapeStates.record;

export const confirmLimitMs = 2000;
export const confirmIntervalMs = 100;

function readInt([argument]: OscMessage["args"]): number | undefined {
  return argument?.type === "i" ? argument.value : undefined;
}

function formatElapsed(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function chooseTarget(mode: RecorderSettings["mode"], state: number): TapeTarget | undefined {
  const isRecording = state === tapeStates.record;
  switch (mode) {
    case "record":
      return isRecording ? undefined : tapeStates.record;
    case "stop":
      return isRecording || state === tapeStates.pauseRecord ? tapeStates.stop : undefined;
    case "toggle":
      return isRecording ? tapeStates.stop : tapeStates.record;
  }
}

async function queryInt(client: X32Client, address: string): Promise<NumberResult> {
  const reply = await client.query(address);
  if (!reply.ok) {
    return reply;
  }
  const value = readInt(reply.args);
  return value === undefined
    ? { ok: false, error: { kind: "unexpected-reply" } }
    : { ok: true, value };
}

export function createRecorderKeys({
  clients,
  reportFailure,
  wait = (ms) => delay(ms),
}: RecorderKeysOptions) {
  const keys = new Map<string, RecorderKey>();
  const recordingDevices = new Set<string>();
  const enqueuePress = createQueue();
  let areProfilesLoaded = false;
  clients.addListener({
    showChange,
    shownAddresses: (device) => (portsOf(device).length > 0 ? [tapeStateAddress] : []),
  });

  function portsOf(device: string): KeyPort[] {
    return Array.from(keys.values()).flatMap(({ port, parsed }) =>
      parsed.ok && clients.nameOf(parsed.settings.device) === device ? [port] : [],
    );
  }

  function showTapeState(device: string, state: number): void {
    const isRecording = state === tapeStates.record;
    if (isRecording) {
      recordingDevices.add(device);
    } else {
      recordingDevices.delete(device);
    }
    for (const port of portsOf(device)) {
      port.setState(isRecording ? 1 : 0);
      if (!isRecording) {
        port.setTitle();
      }
    }
  }

  function showElapsed(device: string, seconds: number): void {
    if (recordingDevices.has(device)) {
      for (const port of portsOf(device)) {
        port.setTitle(formatElapsed(seconds));
      }
    }
  }

  function showChange(device: string, { address, args }: OscMessage): void {
    const value = readInt(args);
    if (value === undefined) {
      return;
    }
    if (address === tapeStateAddress) {
      showTapeState(device, value);
    } else if (address === elapsedAddress) {
      showElapsed(device, value);
    }
  }

  async function checkUsbStick(client: X32Client): Promise<RecorderResult> {
    const mounted = await queryInt(client, usbMountedAddress);
    return mounted.ok && mounted.value !== 1
      ? { ok: false, error: { kind: "no-usb-stick" } }
      : mounted;
  }

  async function confirmTarget(client: X32Client, target: TapeTarget): Promise<RecorderResult> {
    for (let waitedMs = 0; ; waitedMs += confirmIntervalMs) {
      const current = await queryInt(client, tapeStateAddress);
      if (!current.ok || current.value === target) {
        return current;
      }
      if (waitedMs >= confirmLimitMs) {
        const kind = target === tapeStates.record ? "not-recording" : "not-stopped";
        return { ok: false, error: { kind } };
      }
      await wait(confirmIntervalMs);
    }
  }

  async function sendMode(client: X32Client, { mode }: RecorderSettings): Promise<RecorderResult> {
    const current = await queryInt(client, tapeStateAddress);
    if (!current.ok) {
      return current;
    }
    const target = chooseTarget(mode, current.value);
    if (target === undefined) {
      return { ok: true };
    }
    if (target === tapeStates.record) {
      const stick = await checkUsbStick(client);
      if (!stick.ok) {
        return stick;
      }
    }
    const sent = await client.send({
      address: tapeStateAddress,
      args: [{ type: "i", value: target }],
    });
    return sent.ok ? await confirmTarget(client, target) : sent;
  }

  async function run({ port, parsed }: RecorderKey, operation: RecorderOperation): Promise<void> {
    if (!parsed.ok) {
      port.showAlert();
      reportFailure({ error: parsed.error });
      return;
    }
    const { settings } = parsed;
    const client = clients.get(settings.device);
    const result: RecorderResult = client
      ? await operation(client, settings)
      : { ok: false, error: { kind: "unknown-device" } };
    if (!result.ok) {
      port.showAlert();
      reportFailure({ error: result.error, settings });
    }
  }

  const readState: RecorderOperation = (client) => queryInt(client, tapeStateAddress);

  return {
    async show(id: string, port: KeyPort, settings: unknown): Promise<void> {
      const key = { port, parsed: parseRecorderSettings(settings) };
      keys.set(id, key);
      if (areProfilesLoaded) {
        await run(key, readState);
      }
    },
    hide(id: string): void {
      keys.delete(id);
    },
    async press(port: KeyPort, settings: unknown): Promise<void> {
      await enqueuePress(() => run({ port, parsed: parseRecorderSettings(settings) }, sendMode));
    },
    async readConsoles(): Promise<void> {
      areProfilesLoaded = true;
      await Promise.all(Array.from(keys.values(), (key) => run(key, readState)));
    },
  };
}
