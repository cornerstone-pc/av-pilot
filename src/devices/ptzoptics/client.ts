import { connect } from "node:net";
import {
  decodeReply,
  encodePowerInquiry,
  encodePresetRecall,
  encodePresetSave,
  isCameraReply,
  splitFrames,
} from "./visca";

type PtzOpticsClientOptions = { host: string; port: number; timeoutMs?: number };

type CommandError =
  | { kind: "invalid-preset"; preset: number }
  | { kind: "connection-failed"; reason: string }
  | { kind: "timeout"; timeoutMs: number }
  | { kind: "syntax-error" }
  | { kind: "not-executable" }
  | { kind: "unexpected-reply"; hex: string };

type CommandResult = { ok: true } | { ok: false; error: CommandError };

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

function connectionFailed(reason: string): CommandResult {
  return { ok: false, error: { kind: "connection-failed", reason } };
}

export function createPtzOpticsClient({ host, port, timeoutMs = 2000 }: PtzOpticsClientOptions) {
  function sendCommand(
    command: Buffer,
    resultOf: (reply: Buffer) => CommandResult = resultOfReply,
  ): Promise<CommandResult> {
    return new Promise((resolve) => {
      const socket = connect({ host, port });
      let result = connectionFailed("closed before a reply");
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

  return {
    recallPreset: (preset: number) => sendPreset(encodePresetRecall, preset),
    savePreset: (preset: number) => sendPreset(encodePresetSave, preset),
    testConnection: () => sendCommand(encodePowerInquiry(), resultOfAnyReply),
  };
}
