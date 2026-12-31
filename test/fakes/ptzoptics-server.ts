import { createSocket } from "node:dgram";
import { once } from "node:events";
import { createServer as createHttpServer } from "node:http";
import { createServer as createTcpServer, type AddressInfo, type Socket } from "node:net";

const panTiltDirections = [
  "up",
  "down",
  "left",
  "right",
  "leftup",
  "rightup",
  "leftdown",
  "rightdown",
] as const;

type PanTiltDirection = (typeof panTiltDirections)[number];
type ZoomDirection = "tele" | "wide";
type FocusDirection = "far" | "near" | "in" | "out";
type LensSpeed = number | "standard";
type FocusMode = "auto" | "manual";

type CameraCommand =
  | { kind: "power"; isOn: boolean }
  | { kind: "preset-recall"; preset: number }
  | { kind: "preset-set"; preset: number }
  | { kind: "home" }
  | { kind: "pan-tilt-drive"; direction: PanTiltDirection; panSpeed: number; tiltSpeed: number }
  | { kind: "pan-tilt-stop" }
  | { kind: "pan-tilt-absolute"; panSpeed: number; tiltSpeed: number; pan: number; tilt: number }
  | { kind: "zoom-drive"; direction: ZoomDirection; speed: LensSpeed }
  | { kind: "zoom-stop" }
  | { kind: "zoom-direct"; zoom: number }
  | { kind: "focus-mode"; mode: FocusMode | "toggle" }
  | { kind: "focus-drive"; direction: FocusDirection; speed: LensSpeed }
  | { kind: "focus-stop" };

type CameraInquiry =
  | { kind: "power-inquiry" }
  | { kind: "pan-tilt-position-inquiry" }
  | { kind: "zoom-position-inquiry" }
  | { kind: "focus-mode-inquiry" }
  | { kind: "preset-inquiry" };

type UnknownCommand = { kind: "unknown" };
type HttpCommand = CameraCommand | UnknownCommand;
type ViscaCommand = HttpCommand | CameraInquiry;

export type LogEntry =
  | { transport: "tcp" | "udp"; raw: Buffer; command: ViscaCommand; receivedAtMs: number }
  | { transport: "http"; method: string; url: string; command: HttpCommand; receivedAtMs: number };

type Position = { pan: number; tilt: number; zoom: number };

type CameraState = {
  isPoweredOn: boolean;
  position: Position;
  lastPreset: number | null;
  presets: Map<number, Position>;
  panTiltMotion:
    | { kind: "stopped" }
    | { kind: "moving"; direction: PanTiltDirection; panSpeed: number; tiltSpeed: number };
  zoomMotion: { kind: "stopped" } | { kind: "moving"; direction: ZoomDirection; speed: LensSpeed };
  focusMode: FocusMode;
  focusMotion:
    { kind: "stopped" } | { kind: "moving"; direction: FocusDirection; speed: LensSpeed };
};

type PresetMove = {
  from: Position;
  to: Position;
  startedAtMs: number;
  complete: () => void;
  endTimer: NodeJS.Timeout;
};

type PtzOpticsServerOptions = {
  tcpPort?: number;
  udpPort?: number;
  httpPort?: number;
  moveMs?: number;
  completion?: "at-end" | "at-once" | "never";
  answersPosition?: boolean;
  onPacket?: (entry: LogEntry) => void;
};

const host = "127.0.0.1";
const terminator = 0xff;
const unknownCommand: UnknownCommand = { kind: "unknown" };
const acknowledged = Buffer.from("9041ff", "hex");
const completed = Buffer.from("9051ff", "hex");
const syntaxError = Buffer.from("906002ff", "hex");
const notExecutable = Buffer.from("906141ff", "hex");

const viscaDirections = new Map<string, PanTiltDirection>([
  ["0301", "up"],
  ["0302", "down"],
  ["0103", "left"],
  ["0203", "right"],
  ["0101", "leftup"],
  ["0201", "rightup"],
  ["0102", "leftdown"],
  ["0202", "rightdown"],
]);

function isBetween(value: number, min: number, max: number): boolean {
  return value >= min && value <= max;
}

function hasValidSpeeds(panSpeed: number, tiltSpeed: number): boolean {
  return isBetween(panSpeed, 1, 24) && isBetween(tiltSpeed, 1, 20);
}

function toSigned16(value: number): number {
  return value >= 0x8000 ? value - 0x10000 : value;
}

function panTiltDrive(
  direction: PanTiltDirection,
  panSpeed: number,
  tiltSpeed: number,
): HttpCommand {
  return hasValidSpeeds(panSpeed, tiltSpeed)
    ? { kind: "pan-tilt-drive", direction, panSpeed, tiltSpeed }
    : unknownCommand;
}

function panTiltAbsolute(
  panSpeed: number,
  tiltSpeed: number,
  panWord: number,
  tiltWord: number,
): HttpCommand {
  const pan = toSigned16(panWord);
  const tilt = toSigned16(tiltWord);
  const isInRange = isBetween(pan, -0x0990, 0x0990) && isBetween(tilt, -0x01af, 0x0510);
  return hasValidSpeeds(panSpeed, tiltSpeed) && isInRange
    ? { kind: "pan-tilt-absolute", panSpeed, tiltSpeed, pan, tilt }
    : unknownCommand;
}

function zoomDirect(zoom: number): HttpCommand {
  return isBetween(zoom, 0, 0x4000) ? { kind: "zoom-direct", zoom } : unknownCommand;
}

function readNibbles(bytes: Buffer): number {
  return bytes.every((byte) => byte <= 0x0f)
    ? bytes.reduce((value, nibble) => value * 16 + nibble, 0)
    : Number.NaN;
}

function encodeNibbles(value: number): Buffer {
  const digits = (value & 0xffff).toString(16).padStart(4, "0");
  return Buffer.from(Array.from(digits, (digit) => Number.parseInt(digit, 16)));
}

function decodeViscaDrive(parameters: Buffer): ViscaCommand {
  const directionHex = parameters.toString("hex", 2);
  if (directionHex === "0303") {
    return { kind: "pan-tilt-stop" };
  }
  const direction = viscaDirections.get(directionHex);
  return direction === undefined
    ? unknownCommand
    : panTiltDrive(direction, parameters.readUInt8(0), parameters.readUInt8(1));
}

function decodeLensDrive(parameter: number): { isForward: boolean; speed: LensSpeed } | null {
  if (parameter === 0x02 || parameter === 0x03) {
    return { isForward: parameter === 0x02, speed: "standard" };
  }
  if (isBetween(parameter, 0x20, 0x27) || isBetween(parameter, 0x30, 0x37)) {
    return { isForward: parameter < 0x30, speed: parameter & 0x0f };
  }
  return null;
}

function decodeViscaZoom(parameter: number): ViscaCommand {
  if (parameter === 0x00) {
    return { kind: "zoom-stop" };
  }
  const drive = decodeLensDrive(parameter);
  return drive === null
    ? unknownCommand
    : { kind: "zoom-drive", direction: drive.isForward ? "tele" : "wide", speed: drive.speed };
}

function decodeViscaFocus(parameter: number): ViscaCommand {
  if (parameter === 0x00) {
    return { kind: "focus-stop" };
  }
  const drive = decodeLensDrive(parameter);
  return drive === null
    ? unknownCommand
    : { kind: "focus-drive", direction: drive.isForward ? "far" : "near", speed: drive.speed };
}

function decodeViscaPreset(operation: number, preset: number): ViscaCommand {
  if (!isBetween(preset, 0, 127)) {
    return unknownCommand;
  }
  switch (operation) {
    case 0x01:
      return { kind: "preset-set", preset };
    case 0x02:
      return { kind: "preset-recall", preset };
    default:
      return unknownCommand;
  }
}

function decodeViscaWithParameters(prefix: string, parameters: Buffer): ViscaCommand {
  switch (`${prefix}:${parameters.length}`) {
    case "81010601:4":
      return decodeViscaDrive(parameters);
    case "81010602:10":
      return panTiltAbsolute(
        parameters.readUInt8(0),
        parameters.readUInt8(1),
        readNibbles(parameters.subarray(2, 6)),
        readNibbles(parameters.subarray(6)),
      );
    case "81010407:1":
      return decodeViscaZoom(parameters.readUInt8(0));
    case "81010447:4":
      return zoomDirect(readNibbles(parameters));
    case "81010408:1":
      return decodeViscaFocus(parameters.readUInt8(0));
    case "8101043f:2":
      return decodeViscaPreset(parameters.readUInt8(0), parameters.readUInt8(1));
    default:
      return unknownCommand;
  }
}

function decodeVisca(frame: Buffer): ViscaCommand {
  switch (frame.toString("hex")) {
    case "8101040002ff":
      return { kind: "power", isOn: true };
    case "8101040003ff":
      return { kind: "power", isOn: false };
    case "8101043802ff":
      return { kind: "focus-mode", mode: "auto" };
    case "8101043803ff":
      return { kind: "focus-mode", mode: "manual" };
    case "8101043810ff":
      return { kind: "focus-mode", mode: "toggle" };
    case "81010604ff":
      return { kind: "home" };
    case "81090400ff":
      return { kind: "power-inquiry" };
    case "81090438ff":
      return { kind: "focus-mode-inquiry" };
    case "8109043fff":
      return { kind: "preset-inquiry" };
    case "81090447ff":
      return { kind: "zoom-position-inquiry" };
    case "81090612ff":
      return { kind: "pan-tilt-position-inquiry" };
    default:
      return frame.at(-1) === terminator
        ? decodeViscaWithParameters(frame.toString("hex", 0, 4), frame.subarray(4, -1))
        : unknownCommand;
  }
}

function splitFrames(bytes: Buffer): { frames: Buffer[]; rest: Buffer } {
  const frames: Buffer[] = [];
  let start = 0;
  let end = bytes.indexOf(terminator);
  while (end !== -1) {
    frames.push(bytes.subarray(start, end + 1));
    start = end + 1;
    end = bytes.indexOf(terminator, start);
  }
  return { frames, rest: bytes.subarray(start) };
}

function parseDecimal(text: string | undefined): number {
  return text !== undefined && /^\d{1,3}$/.test(text) ? Number(text) : Number.NaN;
}

function parseHexWord(text: string | undefined): number {
  return text !== undefined && /^[0-9a-f]{4}$/i.test(text) ? Number.parseInt(text, 16) : Number.NaN;
}

function decodeHttpPreset(
  kind: "preset-set" | "preset-recall",
  text: string | undefined,
): HttpCommand {
  const preset = parseDecimal(text);
  return isBetween(preset, 0, 89) || isBetween(preset, 100, 254)
    ? { kind, preset }
    : unknownCommand;
}

function decodeHttpZoom(direction: ZoomDirection, text: string | undefined): HttpCommand {
  const speed = parseDecimal(text);
  return isBetween(speed, 0, 7) ? { kind: "zoom-drive", direction, speed } : unknownCommand;
}

function decodeHttpFocus(direction: FocusDirection, text: string | undefined): HttpCommand {
  const speed = parseDecimal(text);
  return isBetween(speed, 0, 7) ? { kind: "focus-drive", direction, speed } : unknownCommand;
}

function decodeHttp(method: string, url: string): HttpCommand {
  const { pathname, search } = new URL(url, `http://${host}`);
  const [query, action, first, second, third, fourth] = search.slice(1).split("&");
  if (method !== "GET" || pathname !== "/cgi-bin/ptzctrl.cgi" || query !== "ptzcmd") {
    return unknownCommand;
  }
  if (action === undefined) {
    return unknownCommand;
  }
  switch (action) {
    case "poscall":
      return decodeHttpPreset("preset-recall", first);
    case "posset":
      return decodeHttpPreset("preset-set", first);
    case "home":
      return { kind: "home" };
    case "ptzstop":
      return { kind: "pan-tilt-stop" };
    case "abs":
      return panTiltAbsolute(
        parseDecimal(first),
        parseDecimal(second),
        parseHexWord(third),
        parseHexWord(fourth),
      );
    case "zoomin":
      return decodeHttpZoom("tele", first);
    case "zoomout":
      return decodeHttpZoom("wide", first);
    case "zoomstop":
      return { kind: "zoom-stop" };
    case "zoomto":
      return isBetween(parseDecimal(first), 0, 7)
        ? zoomDirect(parseHexWord(second))
        : unknownCommand;
    case "focusin":
      return decodeHttpFocus("in", first);
    case "focusout":
      return decodeHttpFocus("out", first);
    case "focusstop":
      return { kind: "focus-stop" };
    default: {
      const direction = panTiltDirections.find((candidate) => candidate === action);
      return direction === undefined
        ? unknownCommand
        : panTiltDrive(direction, parseDecimal(first), parseDecimal(second));
    }
  }
}

function defaultPresetPosition(preset: number): Position {
  const step = preset + 1;
  return { pan: step * 9, tilt: step * 4, zoom: step * 64 };
}

function positionBetween(from: Position, to: Position, progress: number): Position {
  const between = (start: number, end: number) => Math.round(start + (end - start) * progress);
  return {
    pan: between(from.pan, to.pan),
    tilt: between(from.tilt, to.tilt),
    zoom: between(from.zoom, to.zoom),
  };
}

function createCameraState(): CameraState {
  return {
    isPoweredOn: true,
    position: { pan: 0, tilt: 0, zoom: 0 },
    lastPreset: null,
    presets: new Map(),
    panTiltMotion: { kind: "stopped" },
    zoomMotion: { kind: "stopped" },
    focusMode: "auto",
    focusMotion: { kind: "stopped" },
  };
}

function canExecute(state: CameraState, command: CameraCommand): boolean {
  return command.kind !== "focus-drive" || state.focusMode === "manual";
}

function toggledFocusMode(mode: FocusMode): FocusMode {
  return mode === "auto" ? "manual" : "auto";
}

function applyCommand(state: CameraState, command: CameraCommand): void {
  switch (command.kind) {
    case "power":
      state.isPoweredOn = command.isOn;
      return;
    case "preset-recall":
      state.lastPreset = command.preset;
      state.position = state.presets.get(command.preset) ?? defaultPresetPosition(command.preset);
      state.panTiltMotion = { kind: "stopped" };
      state.zoomMotion = { kind: "stopped" };
      return;
    case "preset-set":
      state.lastPreset = command.preset;
      state.presets.set(command.preset, state.position);
      return;
    case "home":
      state.position = { ...state.position, pan: 0, tilt: 0 };
      state.panTiltMotion = { kind: "stopped" };
      return;
    case "pan-tilt-drive": {
      const { direction, panSpeed, tiltSpeed } = command;
      state.panTiltMotion = { kind: "moving", direction, panSpeed, tiltSpeed };
      return;
    }
    case "pan-tilt-stop":
      state.panTiltMotion = { kind: "stopped" };
      return;
    case "pan-tilt-absolute":
      state.position = { ...state.position, pan: command.pan, tilt: command.tilt };
      state.panTiltMotion = { kind: "stopped" };
      return;
    case "zoom-drive":
      state.zoomMotion = { kind: "moving", direction: command.direction, speed: command.speed };
      return;
    case "zoom-stop":
      state.zoomMotion = { kind: "stopped" };
      return;
    case "zoom-direct":
      state.position = { ...state.position, zoom: command.zoom };
      state.zoomMotion = { kind: "stopped" };
      return;
    case "focus-mode":
      state.focusMode =
        command.mode === "toggle" ? toggledFocusMode(state.focusMode) : command.mode;
      state.focusMotion = { kind: "stopped" };
      return;
    case "focus-drive":
      state.focusMotion = { kind: "moving", direction: command.direction, speed: command.speed };
      return;
    case "focus-stop":
      state.focusMotion = { kind: "stopped" };
      return;
    default: {
      const _exhaustive: never = command;
      return _exhaustive;
    }
  }
}

function inquiryReply(...payload: Buffer[]): Buffer {
  return Buffer.concat([Buffer.from([0x90, 0x50]), ...payload, Buffer.from([terminator])]);
}

function answerInquiry(state: CameraState, command: CameraInquiry): Buffer {
  switch (command.kind) {
    case "power-inquiry":
      return inquiryReply(Buffer.from([state.isPoweredOn ? 0x02 : 0x03]));
    case "pan-tilt-position-inquiry":
      return inquiryReply(encodeNibbles(state.position.pan), encodeNibbles(state.position.tilt));
    case "zoom-position-inquiry":
      return inquiryReply(encodeNibbles(state.position.zoom));
    case "focus-mode-inquiry":
      return inquiryReply(Buffer.from([state.focusMode === "auto" ? 0x02 : 0x03]));
    case "preset-inquiry":
      return inquiryReply(Buffer.from([state.lastPreset ?? 0]));
  }
}

export function boundPort(address: AddressInfo | string | null): number {
  if (address === null || typeof address === "string") {
    throw new Error("The server has no network port");
  }
  return address.port;
}

export async function startPtzOpticsServer({
  tcpPort = 0,
  udpPort = 0,
  httpPort = 0,
  moveMs = 0,
  completion = "at-end",
  answersPosition = true,
  onPacket,
}: PtzOpticsServerOptions = {}) {
  let state = createCameraState();
  let log: LogEntry[] = [];
  let presetMove: PresetMove | undefined;
  const connections = new Set<Socket>();

  function record(entry: LogEntry): void {
    log.push(entry);
    onPacket?.(entry);
  }

  function updatePosition(): void {
    if (presetMove !== undefined) {
      const { from, to, startedAtMs } = presetMove;
      const progress = Math.min((performance.now() - startedAtMs) / moveMs, 1);
      state.position = positionBetween(from, to, progress);
    }
  }

  function endPresetMove(): void {
    if (presetMove !== undefined) {
      const { complete, endTimer } = presetMove;
      updatePosition();
      clearTimeout(endTimer);
      presetMove = undefined;
      complete();
    }
  }

  function dropPresetMove(): void {
    clearTimeout(presetMove?.endTimer);
    presetMove = undefined;
  }

  function startPresetMove(from: Position, sendCompletion: () => void): void {
    const to = state.position;
    if (completion === "at-once") {
      sendCompletion();
    }
    const complete = completion === "at-end" ? sendCompletion : () => {};
    if (moveMs === 0) {
      complete();
      return;
    }
    state.position = from;
    presetMove = {
      from,
      to,
      startedAtMs: performance.now(),
      complete,
      endTimer: setTimeout(() => {
        state.position = to;
        dropPresetMove();
        complete();
      }, moveMs),
    };
  }

  function runCommand(command: CameraCommand, sendCompletion: () => void): void {
    endPresetMove();
    const { position } = state;
    applyCommand(state, command);
    if (command.kind === "preset-recall") {
      startPresetMove(position, sendCompletion);
      return;
    }
    sendCompletion();
  }

  function handleFrame(transport: "tcp" | "udp", raw: Buffer, send: (reply: Buffer) => void): void {
    const command = decodeVisca(raw);
    record({ transport, raw, command, receivedAtMs: performance.now() });
    switch (command.kind) {
      case "unknown":
        send(syntaxError);
        return;
      case "pan-tilt-position-inquiry":
      case "zoom-position-inquiry":
        if (answersPosition) {
          updatePosition();
          send(answerInquiry(state, command));
        }
        return;
      case "power-inquiry":
      case "focus-mode-inquiry":
      case "preset-inquiry":
        send(answerInquiry(state, command));
        return;
      case "power":
      case "preset-recall":
      case "preset-set":
      case "home":
      case "pan-tilt-drive":
      case "pan-tilt-stop":
      case "pan-tilt-absolute":
      case "zoom-drive":
      case "zoom-stop":
      case "zoom-direct":
      case "focus-mode":
      case "focus-drive":
      case "focus-stop":
        if (!canExecute(state, command)) {
          send(notExecutable);
          return;
        }
        send(acknowledged);
        runCommand(command, () => send(completed));
    }
  }

  const tcpServer = createTcpServer((connection) => {
    let pending = Buffer.alloc(0);
    connections.add(connection);
    connection.on("close", () => connections.delete(connection));
    connection.on("error", () => connection.destroy());
    connection.on("data", (chunk: Buffer) => {
      const { frames, rest } = splitFrames(Buffer.concat([pending, chunk]));
      pending = Buffer.from(rest);
      for (const frame of frames) {
        handleFrame("tcp", frame, (reply) => connection.write(reply));
      }
    });
  });

  const udpSocket = createSocket("udp4");
  udpSocket.on("message", (datagram, client) => {
    const { frames, rest } = splitFrames(datagram);
    const received = rest.length === 0 ? frames : [...frames, rest];
    for (const frame of received) {
      handleFrame("udp", frame, (reply) => udpSocket.send(reply, client.port, client.address));
    }
  });

  const httpServer = createHttpServer(({ method = "", url = "" }, response) => {
    const command = decodeHttp(method, url);
    record({ transport: "http", method, url, command, receivedAtMs: performance.now() });
    if (command.kind === "unknown") {
      response.writeHead(400).end();
      return;
    }
    if (canExecute(state, command)) {
      runCommand(command, () => {});
    }
    response.writeHead(200).end();
  });

  const listening = [tcpServer, udpSocket, httpServer].map((server) => once(server, "listening"));
  tcpServer.listen(tcpPort, host);
  udpSocket.bind(udpPort, host);
  httpServer.listen(httpPort, host);
  await Promise.all(listening);

  return {
    tcpPort: boundPort(tcpServer.address()),
    udpPort: udpSocket.address().port,
    httpPort: boundPort(httpServer.address()),
    log: (): readonly LogEntry[] => [...log],
    state(): CameraState {
      updatePosition();
      return structuredClone(state);
    },
    reset(): void {
      dropPresetMove();
      state = createCameraState();
      log = [];
    },
    async stop(): Promise<void> {
      dropPresetMove();
      const closed = [tcpServer, udpSocket, httpServer].map((server) => once(server, "close"));
      tcpServer.close();
      udpSocket.close();
      httpServer.close();
      httpServer.closeAllConnections();
      for (const connection of connections) {
        connection.destroy();
      }
      await Promise.all(closed);
    },
  };
}
