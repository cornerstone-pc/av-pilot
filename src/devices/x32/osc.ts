type OscArgument =
  { type: "i"; value: number } | { type: "f"; value: number } | { type: "s"; value: string };

export type OscMessage = { address: string; args: OscArgument[] };

type EncodeResult =
  { ok: true; packet: Buffer } | { ok: false; error: { kind: "invalid-message" } };

type DecodeErrorKind =
  | "invalid-address"
  | "invalid-type-tags"
  | "unsupported-type"
  | "invalid-argument"
  | "trailing-bytes";

type DecodeFailure = { ok: false; error: { kind: DecodeErrorKind } };

type DecodeResult = { ok: true; message: OscMessage } | DecodeFailure;

type DecodedArgument = { ok: true; argument: OscArgument; end: number } | DecodeFailure;

const wordLength = 4;
const minInt32 = -(2 ** 31);
const maxInt32 = 2 ** 31 - 1;

function paddedLength(length: number): number {
  return Math.ceil(length / wordLength) * wordLength;
}

function isEncodable(argument: OscArgument): boolean {
  switch (argument.type) {
    case "i":
      return (
        Number.isInteger(argument.value) && argument.value >= minInt32 && argument.value <= maxInt32
      );
    case "f":
      return Number.isFinite(argument.value);
    case "s":
      return !argument.value.includes("\0");
  }
}

function encodeString(value: string): Buffer {
  const encoded = Buffer.alloc(paddedLength(Buffer.byteLength(value) + 1));
  encoded.write(value);
  return encoded;
}

function encodeArgument(argument: OscArgument): Buffer {
  const word = Buffer.alloc(wordLength);
  switch (argument.type) {
    case "i":
      word.writeInt32BE(argument.value);
      return word;
    case "f":
      word.writeFloatBE(argument.value);
      return word;
    case "s":
      return encodeString(argument.value);
  }
}

export function encodeOscMessage({ address, args }: OscMessage): EncodeResult {
  if (!address.startsWith("/") || address.includes("\0") || !args.every(isEncodable)) {
    return { ok: false, error: { kind: "invalid-message" } };
  }
  const typeTags = `,${args.map(({ type }) => type).join("")}`;
  const parts = [encodeString(address), encodeString(typeTags), ...args.map(encodeArgument)];
  return { ok: true, packet: Buffer.concat(parts) };
}

function failure(kind: DecodeErrorKind): DecodeFailure {
  return { ok: false, error: { kind } };
}

function decodeString(packet: Buffer, start: number): { value: string; end: number } | null {
  const terminator = packet.indexOf(0, start);
  if (terminator === -1) {
    return null;
  }
  const end = start + paddedLength(terminator + 1 - start);
  const padding = packet.subarray(terminator, end);
  if (end > packet.length || padding.some((byte) => byte !== 0)) {
    return null;
  }
  return { value: packet.toString("utf8", start, terminator), end };
}

function decodeArgument(packet: Buffer, type: string, start: number): DecodedArgument {
  const end = start + wordLength;
  switch (type) {
    case "i":
      return end > packet.length
        ? failure("invalid-argument")
        : { ok: true, argument: { type, value: packet.readInt32BE(start) }, end };
    case "f":
      return end > packet.length
        ? failure("invalid-argument")
        : { ok: true, argument: { type, value: packet.readFloatBE(start) }, end };
    case "s": {
      const text = decodeString(packet, start);
      return text === null
        ? failure("invalid-argument")
        : { ok: true, argument: { type, value: text.value }, end: text.end };
    }
    default:
      return failure("unsupported-type");
  }
}

export function decodeOscMessage(packet: Buffer): DecodeResult {
  const address = decodeString(packet, 0);
  if (address === null || !address.value.startsWith("/")) {
    return failure("invalid-address");
  }
  if (address.end === packet.length) {
    return { ok: true, message: { address: address.value, args: [] } };
  }
  const typeTags = decodeString(packet, address.end);
  if (typeTags === null || !typeTags.value.startsWith(",")) {
    return failure("invalid-type-tags");
  }
  const args: OscArgument[] = [];
  let offset = typeTags.end;
  for (const type of typeTags.value.slice(1)) {
    const decoded = decodeArgument(packet, type, offset);
    if (!decoded.ok) {
      return decoded;
    }
    args.push(decoded.argument);
    offset = decoded.end;
  }
  return offset === packet.length
    ? { ok: true, message: { address: address.value, args } }
    : failure("trailing-bytes");
}
