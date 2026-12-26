import type { QueryResult, SendFailure, SendResult } from "./client";
import { nearestFaderStep } from "./fader";
import type { OscMessage } from "./osc";

type FaderRampsOptions = {
  query: (address: string) => Promise<QueryResult>;
  send: (message: OscMessage) => Promise<SendResult>;
};

type FaderRamp = { address: string; level: number; durationMs: number; onStart?: () => void };

type LevelFailure =
  Extract<QueryResult, { ok: false }> | { ok: false; error: { kind: "unexpected-reply" } };

type LevelResult = { ok: true; level: number } | LevelFailure;

type RampResult = { ok: true } | LevelFailure | { ok: false; error: { kind: "canceled" } };

const stepIntervalMs = 50;

export function createFaderRamps({ query, send }: FaderRampsOptions) {
  const runningRamps = new Map<string, (result: RampResult) => void>();

  async function readLevel(address: string): Promise<LevelResult> {
    const reply = await query(address);
    if (!reply.ok) {
      return reply;
    }
    const [argument] = reply.args;
    return argument?.type === "f"
      ? { ok: true, level: argument.value }
      : { ok: false, error: { kind: "unexpected-reply" } };
  }

  function cancelFaderRamp(address: string): void {
    runningRamps.get(address)?.({ ok: false, error: { kind: "canceled" } });
  }

  function stopAll(failure: SendFailure): void {
    for (const stop of runningRamps.values()) {
      stop(failure);
    }
  }

  async function rampFader({
    address,
    level,
    durationMs,
    onStart,
  }: FaderRamp): Promise<RampResult> {
    if (!(level >= 0 && level <= 1)) {
      return { ok: false, error: { kind: "invalid-message" } };
    }
    cancelFaderRamp(address);
    const { promise, resolve } = Promise.withResolvers<RampResult>();
    runningRamps.set(address, resolve);
    let timer: NodeJS.Timeout | undefined;

    function startSteps(startLevel: number): void {
      const startedAtMs = performance.now();
      timer = setInterval(() => {
        const elapsedMs = performance.now() - startedAtMs;
        const isLast = elapsedMs >= durationMs;
        const value = isLast ? level : startLevel + (level - startLevel) * (elapsedMs / durationMs);
        if (isLast) {
          clearInterval(timer);
        }
        void send({ address, args: [{ type: "f", value }] }).then((sent) => {
          if (isLast || !sent.ok) {
            resolve(sent);
          }
        });
      }, stepIntervalMs);
    }

    void readLevel(address).then((current) => {
      if (runningRamps.get(address) !== resolve) {
        return;
      }
      if (!current.ok) {
        resolve(current);
        return;
      }
      onStart?.();
      if (nearestFaderStep(current.level) === nearestFaderStep(level)) {
        resolve({ ok: true });
      } else {
        startSteps(current.level);
      }
    });
    const result = await promise;
    clearInterval(timer);
    if (runningRamps.get(address) === resolve) {
      runningRamps.delete(address);
    }
    return result;
  }

  return { rampFader, cancelFaderRamp, stopAll };
}
