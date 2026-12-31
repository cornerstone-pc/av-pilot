type ViscaReply =
  | { kind: "ack" }
  | { kind: "completion" }
  | { kind: "syntax-error" }
  | { kind: "not-executable" }
  | { kind: "unrecognized"; hex: string };

type PositionReply =
  | { kind: "pan-tilt-position"; pan: number; tilt: number }
  | { kind: "zoom-position"; zoom: number };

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

export function encodePanTiltPositionInquiry(): Buffer {
  return Buffer.from([0x81, 0x09, 0x06, 0x12, terminator]);
}

export function encodeZoomPositionInquiry(): Buffer {
  return Buffer.from([0x81, 0x09, 0x04, 0x47, terminator]);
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

export function socketNumberOf(frame: Buffer): number {
  return frame.readUInt8(1) & 0x0f;
}

function readWord(nibbles: Buffer): Buffer {
  return Buffer.from(nibbles.toString("hex").replaceAll(/0(.)/g, "$1"), "hex");
}

export function decodePosition(frame: Buffer): PositionReply | undefined {
  const hex = frame.toString("hex");
  if (/^9050(0.){8}ff$/.test(hex)) {
    const pan = readWord(frame.subarray(2, 6)).readInt16BE();
    const tilt = readWord(frame.subarray(6, 10)).readInt16BE();
    return { kind: "pan-tilt-position", pan, tilt };
  }
  if (/^9050(0.){4}ff$/.test(hex)) {
    return { kind: "zoom-position", zoom: readWord(frame.subarray(2, 6)).readUInt16BE() };
  }
  return undefined;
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
