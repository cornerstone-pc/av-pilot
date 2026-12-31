import { connect } from "node:net";
import {
  decodePosition,
  decodeReply,
  encodePanTiltPositionInquiry,
  encodePowerInquiry,
  encodePresetRecall,
  encodePresetSave,
  encodeZoomPositionInquiry,
  isCameraReply,
  socketNumberOf,
  splitFrames,
} from "./visca";

type PtzOpticsClientOptions = {
  host: string;
  port: number;
  timeoutMs?: number;
  sampleIntervalMs?: number;
  minimumMoveMs?: number;
};

type CommandError =
  | { kind: "invalid-preset"; preset: number }
  | { kind: "connection-failed"; reason: string }
  | { kind: "timeout"; timeoutMs: number }
  | { kind: "syntax-error" }
  | { kind: "not-executable" }
  | { kind: "unexpected-reply"; hex: string };

type Failure = { ok: false; error: CommandError };

type CommandResult = { ok: true } | Failure;

type MoveSignals = {
  ackMs: number;
  completionMs: number | undefined;
  firstPositionChangeMs: number | undefined;
};

type MoveEnd = MoveSignals & { cause: "position" | "completion" | "limit"; endMs: number };

type MoveResult = { ok: true; moveEnd: Promise<MoveEnd> } | Failure;

type Position = { pan: number; tilt: number; zoom: number };

function isValidPreset(preset: number): boolean {
  return Number.isInteger(preset) && preset >= 0 && preset <= 89;
}

function resultOfReply(frame: Buffer): CommandResult {
  const reply = decodeReply(frame);
  switch (reply.kind) {
    case "ack":
    case "completion":
      return { ok: true };
    case "syntax-error":
    case "not-executable":
      return { ok: false, error: reply };
    case "unrecognized":
      return { ok: false, error: { kind: "unexpected-reply", hex: reply.hex } };
  }
}

function resultOfAnyReply(frame: Buffer): CommandResult {
  return isCameraReply(frame)
    ? { ok: true }
    : { ok: false, error: { kind: "unexpected-reply", hex: frame.toString("hex") } };
}

function connectionFailed(reason: string): Failure {
  return { ok: false, error: { kind: "connection-failed", reason } };
}

function isSamePosition(left: Position, right: Position): boolean {
  return left.pan === right.pan && left.tilt === right.tilt && left.zoom === right.zoom;
}

export function createPtzOpticsClient({
  host,
  port,
  timeoutMs = 2000,
  sampleIntervalMs = 200,
  minimumMoveMs = 500,
}: PtzOpticsClientOptions) {
  function sendCommand(
    command: Buffer,
    resultOf: (reply: Buffer) => CommandResult = resultOfReply,
  ): Promise<CommandResult> {
    return new Promise((resolve) => {
      const socket = connect({ host, port });
      let result: CommandResult = connectionFailed("closed before a reply");
      let received = Buffer.alloc(0);

      function finish(finalResult: CommandResult): void {
        result = finalResult;
        socket.destroy();
      }

      const timer = setTimeout(
        () => finish({ ok: false, error: { kind: "timeout", timeoutMs } }),
        timeoutMs,
      );
      socket.on("connect", () => socket.write(command));
      socket.on("data", (chunk: Buffer) => {
        received = Buffer.concat([received, chunk]);
        const [firstReply] = splitFrames(received).frames;
        if (firstReply !== undefined) {
          finish(resultOf(firstReply));
        }
      });
      socket.on("error", (error: NodeJS.ErrnoException) =>
        finish(connectionFailed(error.code ?? error.message)),
      );
      socket.on("close", () => {
        clearTimeout(timer);
        resolve(result);
      });
    });
  }

  async function sendPreset(
    encode: (preset: number) => Buffer,
    preset: number,
  ): Promise<CommandResult> {
    return isValidPreset(preset)
      ? sendCommand(encode(preset))
      : { ok: false, error: { kind: "invalid-preset", preset } };
  }

  function startMove(preset: number, limitMs: number): Promise<MoveResult> {
    return new Promise((resolve) => {
      const { promise: moveEnd, resolve: reportEnd } = Promise.withResolvers<MoveEnd>();
      const socket = connect({ host, port });
      let received = Buffer.alloc(0);
      let sentAtMs = performance.now();
      let ackSocketNumber: number | undefined;
      const signals: MoveSignals = {
        ackMs: 0,
        completionMs: undefined,
        firstPositionChangeMs: undefined,
      };
      let panTilt: { pan: number; tilt: number } | undefined;
      let startPosition: Position | undefined;
      let lastPosition: Position | undefined;
      let isStill = false;
      let sampleTimer: NodeJS.Timeout | undefined;
      let limitTimer: NodeJS.Timeout | undefined;

      function elapsedMs(): number {
        return performance.now() - sentAtMs;
      }

      function fail(failure: Failure): void {
        clearTimeout(ackTimer);
        socket.destroy();
        resolve(failure);
      }

      function end(cause: MoveEnd["cause"]): void {
        clearTimeout(limitTimer);
        socket.destroy();
        reportEnd({ ...signals, cause, endMs: elapsedMs() });
      }

      function hasCompletionEnd(): boolean {
        const { completionMs } = signals;
        if (completionMs === undefined) {
          return false;
        }
        return completionMs >= minimumMoveMs && (lastPosition === undefined || isStill);
      }

      function endIfStopped(): void {
        if (hasCompletionEnd()) {
          end("completion");
        } else if (signals.firstPositionChangeMs !== undefined && isStill) {
          end("position");
        }
      }

      function askPosition(): void {
        socket.write(encodePanTiltPositionInquiry());
        socket.write(encodeZoomPositionInquiry());
      }

      function acceptFirstReply(frame: Buffer): void {
        const result = resultOfReply(frame);
        if (!result.ok) {
          fail(result);
          return;
        }
        clearTimeout(ackTimer);
        ackSocketNumber = socketNumberOf(frame);
        signals.ackMs = elapsedMs();
        limitTimer = setTimeout(() => end("limit"), Math.max(limitMs - signals.ackMs, 0));
        sampleTimer = setInterval(askPosition, sampleIntervalMs);
        askPosition();
        resolve({ ok: true, moveEnd });
      }

      function acceptPosition(position: Position): void {
        startPosition ??= position;
        isStill = lastPosition !== undefined && isSamePosition(position, lastPosition);
        lastPosition = position;
        if (!isSamePosition(position, startPosition)) {
          signals.firstPositionChangeMs ??= elapsedMs();
        }
        endIfStopped();
      }

      function acceptMoveReply(frame: Buffer): void {
        const reply = decodePosition(frame);
        if (reply?.kind === "pan-tilt-position") {
          panTilt = { pan: reply.pan, tilt: reply.tilt };
        } else if (reply?.kind === "zoom-position" && panTilt !== undefined) {
          acceptPosition({ ...panTilt, zoom: reply.zoom });
        } else if (
          decodeReply(frame).kind === "completion" &&
          socketNumberOf(frame) === ackSocketNumber
        ) {
          signals.completionMs ??= elapsedMs();
          endIfStopped();
        }
      }

      const ackTimer = setTimeout(
        () => fail({ ok: false, error: { kind: "timeout", timeoutMs } }),
        timeoutMs,
      );
      socket.on("connect", () => {
        sentAtMs = performance.now();
        socket.write(encodePresetRecall(preset));
      });
      socket.on("data", (chunk: Buffer) => {
        const { frames, rest } = splitFrames(Buffer.concat([received, chunk]));
        received = Buffer.from(rest);
        for (const frame of frames) {
          if (socket.destroyed) {
            return;
          }
          if (ackSocketNumber === undefined) {
            acceptFirstReply(frame);
          } else {
            acceptMoveReply(frame);
          }
        }
      });
      socket.on("error", (error: NodeJS.ErrnoException) =>
        fail(connectionFailed(error.code ?? error.message)),
      );
      socket.on("close", () => {
        clearInterval(sampleTimer);
        fail(connectionFailed("closed before a reply"));
      });
    });
  }

  async function recallPresetUntilStop(preset: number, limitMs: number): Promise<MoveResult> {
    return isValidPreset(preset)
      ? startMove(preset, limitMs)
      : { ok: false, error: { kind: "invalid-preset", preset } };
  }

  return {
    recallPresetUntilStop,
    recallPreset: (preset: number) => sendPreset(encodePresetRecall, preset),
    savePreset: (preset: number) => sendPreset(encodePresetSave, preset),
    testConnection: () => sendCommand(encodePowerInquiry(), resultOfAnyReply),
  };
}
