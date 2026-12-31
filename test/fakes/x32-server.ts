import { createSocket, type RemoteInfo } from "node:dgram";
import { once } from "node:events";

type OscArgument =
  { type: "i"; value: number } | { type: "f"; value: number } | { type: "s"; value: string };

type DecodedPacket =
  { kind: "message"; address: string; args: OscArgument[] } | { kind: "malformed" };

export type ReceivedPacket = { raw: Buffer; decoded: DecodedPacket; receivedAtMs: number };

type FaderWrite = { address: string; level: number; receivedAtMs: number };

type Subscriber = { client: RemoteInfo; expiresAtMs: number };

type RecorderConditions = { isUsbMounted?: boolean; isRecorderStuck?: boolean };

type X32ServerOptions = {
  port?: number;
  now?: () => number;
  recorderTickMs?: number;
  stuckAddress?: string;
  onPacket?: (packet: ReceivedPacket) => void;
};

const host = "127.0.0.1";
const consoleModel = "X32";
const consoleVersion = "2.10";
const lastFaderStep = 1023;
const subscriptionMs = 10_000;
const maxSubscribers = 4;

const strips = [
  ...numbered("/ch", 32, 2),
  ...numbered("/auxin", 8, 2),
  ...numbered("/fxrtn", 8, 2),
  ...numbered("/bus", 16, 2),
  ...numbered("/mtx", 6, 2),
  "/main/st",
  "/main/m",
].map((strip) => `${strip}/mix`);
const levelParents = [...strips, ...numbered("/dca", 8, 1)];
const onAddresses = new Set(levelParents.map((parent) => `${parent}/on`));
const faderAddresses = new Set(levelParents.map((parent) => `${parent}/fader`));
const muteGroupAddresses = new Set(numbered("/config/mute", 6, 1));
const tapeStateAddress = "/-stat/tape/state";
const elapsedAddress = "/-stat/tape/etime";
const usbMountedAddress = "/-stat/usbmounted";
const tapeStates = { stop: 0, record: 4 } as const;
const lastTapeState = 6;

function numbered(prefix: string, count: number, digits: number): string[] {
  return Array.from(
    { length: count },
    (_, index) => `${prefix}/${String(index + 1).padStart(digits, "0")}`,
  );
}

function paddedLength(length: number): number {
  return Math.ceil(length / 4) * 4;
}

function encodeString(value: string): Buffer {
  const encoded = Buffer.alloc(paddedLength(Buffer.byteLength(value) + 1));
  encoded.write(value);
  return encoded;
}

function encodeArgument(argument: OscArgument): Buffer {
  const encoded = Buffer.alloc(4);
  switch (argument.type) {
    case "i":
      encoded.writeInt32BE(argument.value);
      return encoded;
    case "f":
      encoded.writeFloatBE(argument.value);
      return encoded;
    case "s":
      return encodeString(argument.value);
    default: {
      const _exhaustive: never = argument;
      return _exhaustive;
    }
  }
}

function encodeMessage(address: string, args: OscArgument[]): Buffer {
  const typeTags = `,${args.map(({ type }) => type).join("")}`;
  return Buffer.concat([
    encodeString(address),
    encodeString(typeTags),
    ...args.map(encodeArgument),
  ]);
}

function readString(packet: Buffer, start: number): { value: string; end: number } | null {
  const terminator = packet.indexOf(0, start);
  if (terminator === -1) {
    return null;
  }
  const end = start + paddedLength(terminator - start + 1);
  if (packet.subarray(terminator, end).some((byte) => byte !== 0)) {
    return null;
  }
  return { value: packet.toString("utf8", start, terminator), end };
}

function decodeArguments(packet: Buffer, typeTags: string, start: number): OscArgument[] | null {
  const args: OscArgument[] = [];
  let offset = start;
  for (const type of typeTags) {
    if (type === "s") {
      const text = readString(packet, offset);
      if (text === null) {
        return null;
      }
      args.push({ type, value: text.value });
      offset = text.end;
    } else if ((type === "i" || type === "f") && offset + 4 <= packet.length) {
      const value = type === "i" ? packet.readInt32BE(offset) : packet.readFloatBE(offset);
      args.push({ type, value });
      offset += 4;
    } else {
      return null;
    }
  }
  return offset === packet.length ? args : null;
}

function decodePacket(packet: Buffer): DecodedPacket {
  const address = readString(packet, 0);
  if (packet.length % 4 !== 0 || address === null || !address.value.startsWith("/")) {
    return { kind: "malformed" };
  }
  if (address.end === packet.length) {
    return { kind: "message", address: address.value, args: [] };
  }
  const typeTags = readString(packet, address.end);
  if (typeTags === null || !typeTags.value.startsWith(",")) {
    return { kind: "malformed" };
  }
  const args = decodeArguments(packet, typeTags.value.slice(1), typeTags.end);
  return args === null ? { kind: "malformed" } : { kind: "message", address: address.value, args };
}

function createParameters(): Map<string, OscArgument[]> {
  const parameters = new Map<string, OscArgument[]>();
  for (const address of onAddresses) {
    parameters.set(address, [{ type: "i", value: 1 }]);
  }
  for (const address of faderAddresses) {
    parameters.set(address, [{ type: "f", value: 0 }]);
  }
  for (const address of muteGroupAddresses) {
    parameters.set(address, [{ type: "i", value: 0 }]);
  }
  parameters.set(tapeStateAddress, [{ type: "i", value: 0 }]);
  parameters.set(elapsedAddress, [{ type: "i", value: 0 }]);
  parameters.set(usbMountedAddress, [{ type: "i", value: 1 }]);
  return parameters;
}

function parseSwitch(argument: OscArgument): OscArgument[] | null {
  const isOn = argument.type === "s" ? argument.value === "ON" : argument.value === 1;
  const isOff = argument.type === "s" ? argument.value === "OFF" : argument.value === 0;
  return argument.type !== "f" && (isOn || isOff) ? [{ type: "i", value: isOn ? 1 : 0 }] : null;
}

function parseFader({ type, value }: OscArgument): OscArgument[] | null {
  if (type !== "f" || !(value >= 0 && value <= 1)) {
    return null;
  }
  const level = Math.round(value * lastFaderStep) / lastFaderStep;
  return [{ type, value: Math.fround(level) }];
}

function parseTapeState({ type, value }: OscArgument): OscArgument[] | null {
  return type === "i" && value >= 0 && value <= lastTapeState ? [{ type, value }] : null;
}

function parseParameter(address: string, args: OscArgument[]): OscArgument[] | null {
  const isSwitch = onAddresses.has(address) || muteGroupAddresses.has(address);
  const isTapeState = address === tapeStateAddress;
  if (!isSwitch && !isTapeState && !faderAddresses.has(address)) {
    return args;
  }
  const [argument, ...extraArguments] = args;
  if (argument === undefined || extraArguments.length > 0) {
    return null;
  }
  if (isTapeState) {
    return parseTapeState(argument);
  }
  return isSwitch ? parseSwitch(argument) : parseFader(argument);
}

function isSameClient(left: RemoteInfo, right: RemoteInfo): boolean {
  return left.address === right.address && left.port === right.port;
}

export async function startX32Server({
  port = 0,
  now = () => performance.now(),
  recorderTickMs = 1000,
  stuckAddress,
  onPacket,
}: X32ServerOptions = {}) {
  const socket = createSocket("udp4");
  let parameters = createParameters();
  let packets: ReceivedPacket[] = [];
  let faderWrites: FaderWrite[] = [];
  let subscribers: Subscriber[] = [];
  let isRecorderStuck = false;
  let recorderClock: ReturnType<typeof setInterval> | undefined;

  function send(client: RemoteInfo, address: string, args: OscArgument[]): void {
    socket.send(encodeMessage(address, args), client.port, client.address);
  }

  function sendStrings(client: RemoteInfo, address: string, values: string[]): void {
    send(
      client,
      address,
      values.map((value) => ({ type: "s", value })),
    );
  }

  function subscribe(client: RemoteInfo, receivedAtMs: number): void {
    const others = subscribers.filter(
      (subscriber) =>
        subscriber.expiresAtMs > receivedAtMs && !isSameClient(subscriber.client, client),
    );
    subscribers =
      others.length < maxSubscribers
        ? [...others, { client, expiresAtMs: receivedAtMs + subscriptionMs }]
        : others;
  }

  function sendToSubscribers(
    address: string,
    args: OscArgument[],
    { atMs, except }: { atMs: number; except?: RemoteInfo },
  ): void {
    for (const { client, expiresAtMs } of subscribers) {
      if (expiresAtMs > atMs && !(except && isSameClient(client, except))) {
        send(client, address, args);
      }
    }
  }

  function tickRecorderClock(): void {
    const seconds = readNumber(parameters.get(elapsedAddress), elapsedAddress) + 1;
    const elapsed: OscArgument[] = [{ type: "i", value: seconds }];
    parameters.set(elapsedAddress, elapsed);
    sendToSubscribers(elapsedAddress, elapsed, { atMs: now() });
  }

  function changeRecorderClock(previousState: number, state: number): void {
    clearInterval(recorderClock);
    if (state !== tapeStates.record) {
      return;
    }
    if (previousState === tapeStates.stop) {
      parameters.set(elapsedAddress, [{ type: "i", value: 0 }]);
    }
    recorderClock = setInterval(tickRecorderClock, recorderTickMs);
  }

  function setParameter(
    address: string,
    args: OscArgument[],
    sender: RemoteInfo,
    receivedAtMs: number,
  ): void {
    const stored = parseParameter(address, args);
    const isStuck = address === stuckAddress || (address === tapeStateAddress && isRecorderStuck);
    if (stored === null || isStuck) {
      return;
    }
    if (faderAddresses.has(address)) {
      const level = readNumber(stored, address);
      faderWrites.push({ address, level, receivedAtMs });
    }
    const current = parameters.get(address);
    parameters.set(address, stored);
    if (
      current !== undefined &&
      encodeMessage(address, current).equals(encodeMessage(address, stored))
    ) {
      return;
    }
    if (address === tapeStateAddress) {
      changeRecorderClock(readNumber(current, address), readNumber(stored, address));
    }
    sendToSubscribers(address, stored, { atMs: receivedAtMs, except: sender });
  }

  function answerQuery(address: string, client: RemoteInfo, receivedAtMs: number): void {
    switch (address) {
      case "/xremote":
        subscribe(client, receivedAtMs);
        return;
      case "/info":
        sendStrings(client, address, ["V2.05", "osc-server", consoleModel, consoleVersion]);
        return;
      case "/xinfo":
        sendStrings(client, address, [host, "X32-02-4A-53", consoleModel, consoleVersion]);
        return;
      case "/status":
        sendStrings(client, address, ["active", host, "osc-server"]);
        return;
      default: {
        const stored = parameters.get(address);
        if (stored !== undefined) {
          send(client, address, stored);
        }
      }
    }
  }

  function packetsTo(address: string): ReceivedPacket[] {
    return packets.filter(
      ({ decoded }) => decoded.kind === "message" && decoded.address === address,
    );
  }

  function readNumber(args: readonly OscArgument[] | undefined, address: string): number {
    const value = args?.[0]?.value;
    if (typeof value !== "number") {
      throw new Error(`${address} holds no number`);
    }
    return value;
  }

  function readKnown(addresses: Set<string>, address: string): number {
    if (!addresses.has(address)) {
      throw new Error(`${address} is not an address of this kind`);
    }
    return readNumber(parameters.get(address), address);
  }

  socket.on("message", (raw, client) => {
    const receivedAtMs = now();
    const decoded = decodePacket(raw);
    const packet = { raw, decoded, receivedAtMs };
    packets.push(packet);
    onPacket?.(packet);
    if (decoded.kind === "malformed") {
      return;
    }
    if (decoded.args.length === 0) {
      answerQuery(decoded.address, client, receivedAtMs);
    } else {
      setParameter(decoded.address, decoded.args, client, receivedAtMs);
    }
  });

  socket.bind(port, host);
  await once(socket, "listening");

  return {
    port: socket.address().port,
    packets: (): readonly ReceivedPacket[] => [...packets],
    async waitForPackets(address: string, count: number): Promise<readonly ReceivedPacket[]> {
      let matches = packetsTo(address);
      while (matches.length < count) {
        await once(socket, "message");
        matches = packetsTo(address);
      }
      return matches;
    },
    subscriberCount: (): number =>
      subscribers.filter(({ expiresAtMs }) => expiresAtMs > now()).length,
    faderWrites: (): readonly FaderWrite[] => [...faderWrites],
    storedArguments: (address: string): readonly OscArgument[] | undefined =>
      parameters.get(address),
    isMuted: (onAddress: string): boolean => readKnown(onAddresses, onAddress) === 0,
    isMuteGroupActive: (address: string): boolean => readKnown(muteGroupAddresses, address) === 1,
    faderLevel: (address: string): number => readKnown(faderAddresses, address),
    tapeState: (): number => readNumber(parameters.get(tapeStateAddress), tapeStateAddress),
    setRecorderConditions(changes: RecorderConditions): void {
      if (changes.isUsbMounted !== undefined) {
        parameters.set(usbMountedAddress, [{ type: "i", value: changes.isUsbMounted ? 1 : 0 }]);
      }
      isRecorderStuck = changes.isRecorderStuck ?? isRecorderStuck;
    },
    reset(): void {
      clearInterval(recorderClock);
      parameters = createParameters();
      packets = [];
      faderWrites = [];
      subscribers = [];
      isRecorderStuck = false;
    },
    async stop(): Promise<void> {
      clearInterval(recorderClock);
      const closed = once(socket, "close");
      socket.close();
      await closed;
    },
  };
}
