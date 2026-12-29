type ViscaReply =
  | { kind: "ack" }
  | { kind: "completion" }
  | { kind: "syntax-error" }
  | { kind: "not-executable" }
  | { kind: "unrecognized"; hex: string };

const terminator = 0xff;

export function encodePresetRecall(preset: number): Buffer {
  return Buffer.from([0x81, 0x01, 0x04, 0x3f, 0x02, preset, terminator]);
}

export function encodePresetSave(preset: number): Buffer {
  return Buffer.from([0x81, 0x01, 0x04, 0x3f, 0x01, preset, terminator]);
}

export function encodePowerInquiry(): Buffer {
  return Buffer.from([0x81, 0x09, 0x04, 0x00, terminator]);
}

export function isCameraReply(frame: Buffer): boolean {
  return frame[0] === 0x90;
}

export function decodeReply(frame: Buffer): ViscaReply {
  const hex = frame.toString("hex");
  if (/^904.ff$/.test(hex)) {
    return { kind: "ack" };
  }
  if (/^905.ff$/.test(hex)) {
    return { kind: "completion" };
  }
  if (/^906.02ff$/.test(hex)) {
    return { kind: "syntax-error" };
  }
  if (/^906.41ff$/.test(hex)) {
    return { kind: "not-executable" };
  }
  return { kind: "unrecognized", hex };
}

export function splitFrames(bytes: Buffer): { frames: Buffer[]; rest: Buffer } {
  const frames: Buffer[] = [];
  let rest = bytes;
  let end = rest.indexOf(terminator);
  while (end !== -1) {
    frames.push(rest.subarray(0, end + 1));
    rest = rest.subarray(end + 1);
    end = rest.indexOf(terminator);
  }
  return { frames, rest };
}
