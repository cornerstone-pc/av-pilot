import { openSilentUdpServer } from "../test/fakes/clients";
import { startObsServer } from "../test/fakes/obs-server";
import { startPtzOpticsServer } from "../test/fakes/ptzoptics-server";
import { startSpotifyServer } from "../test/fakes/spotify-server";
import { startX32Server } from "../test/fakes/x32-server";
import { playlists, scenes } from "./fakes";

export type DeviceFake = { packetLog: () => object[]; stop: () => Promise<void> };

type CameraOptions = Pick<
  NonNullable<Parameters<typeof startPtzOpticsServer>[0]>,
  "moveMs" | "completion" | "answersPosition"
>;

export type CameraFake = Awaited<ReturnType<typeof startCameraFake>>;

export type ObsFake = Awaited<ReturnType<typeof startObsFake>>;

export type SpotifyFake = Awaited<ReturnType<typeof startSpotifyFake>>;

export type X32Fake = Awaited<ReturnType<typeof startX32Fake>>;

export async function startX32Fake() {
  const server = await startX32Server();

  function writesSince(first: number): string[] {
    return server
      .packets()
      .slice(first)
      .filter(({ decoded }) => decoded.kind === "malformed" || decoded.args.length > 0)
      .map(({ raw }) => raw.toString("hex"));
  }

  return {
    port: server.port,
    packetCount: (): number => server.packets().length,
    hasSubscriber: (): boolean =>
      server
        .packets()
        .some(({ decoded }) => decoded.kind === "message" && decoded.address === "/xremote"),
    writesSince,
    isMuteGroupActive: (group: number): boolean =>
      server.isMuteGroupActive(`/config/mute/${group}`),
    isMuted: (onAddress: string): boolean => server.isMuted(onAddress),
    faderLevel: (address: string): number => server.faderLevel(address),
    faderWrites: () => server.faderWrites(),
    tapeState: (): number => server.tapeState(),
    setRecorderConditions: (changes: Parameters<typeof server.setRecorderConditions>[0]): void =>
      server.setRecorderConditions(changes),
    packetLog: () =>
      server.packets().map(({ raw, decoded, receivedAtMs }) => ({
        atMs: receivedAtMs,
        raw: raw.toString("hex"),
        decoded,
      })),
    stop: () => server.stop(),
  };
}

export async function startCameraFake(options?: CameraOptions) {
  const server = await startPtzOpticsServer(options);
  let stopped: Promise<void> | undefined;

  return {
    port: server.tcpPort,
    packets: (): string[] =>
      server
        .log()
        .map((entry) => (entry.transport === "http" ? entry.url : entry.raw.toString("hex"))),
    state: () => server.state(),
    packetLog: () =>
      server
        .log()
        .map((entry) =>
          entry.transport === "http" ? entry : { ...entry, raw: entry.raw.toString("hex") },
        ),
    commands: (): string[] =>
      server.log().flatMap((entry) => {
        const isPositionInquiry = entry.command.kind.endsWith("-position-inquiry");
        return entry.transport === "http" || isPositionInquiry ? [] : [entry.raw.toString("hex")];
      }),
    stop: (): Promise<void> => (stopped ??= server.stop()),
  };
}

export async function startObsFake(password: string) {
  const server = startObsServer({ password, scenes });
  let stopped: Promise<void> | undefined;

  return {
    port: server.port,
    messages: (): unknown[] => server.log().map(({ message }) => message),
    sceneChanges: () => server.sceneChanges(),
    setScenes: (names: string[]): void => server.setScenes(names),
    packetLog: () =>
      server.log().map(({ message, receivedAtMs }) => ({ atMs: receivedAtMs, message })),
    stop: (): Promise<void> => (stopped ??= server.stop()),
  };
}

export async function startSpotifyFake() {
  const server = await startSpotifyServer({
    playlists,
    conditions: {
      devices: [
        { id: "booth-mac", name: "Booth Mac", isActive: true },
        { id: "lobby-mac", name: "Lobby Mac", isActive: false },
      ],
    },
  });

  return {
    url: server.url,
    requests: (): string[] => server.requests().map(({ method, url }) => `${method} ${url}`),
    playRequests: () =>
      server
        .requests()
        .filter(({ method, url }) => method === "PUT" && url.startsWith("/v1/me/player/play"))
        .map(({ url, body }) => ({ url, body })),
    playerRequests: (): string[] =>
      server
        .requests()
        .filter(({ url }) => url.startsWith("/v1/me/player"))
        .map(({ method, url, body }) => `${method} ${url} ${body}`.trimEnd()),
    playback: () => server.playback(),
    setPlayback: (playback: Parameters<typeof server.setPlayback>[0]): void =>
      server.setPlayback(playback),
    setConditions: (changes: Parameters<typeof server.setConditions>[0]): void =>
      server.setConditions(changes),
    setPlaylistTracks: (...change: Parameters<typeof server.setPlaylistTracks>): void =>
      server.setPlaylistTracks(...change),
    setPlaylists: (...change: Parameters<typeof server.setPlaylists>): void =>
      server.setPlaylists(...change),
    endSignIns: (): void => server.reset(),
    packetLog: () => [...server.requests()],
    stop: () => server.stop(),
  };
}

export async function startSilentConsole() {
  const server = await openSilentUdpServer();
  return { port: server.port, packetLog: () => [], stop: () => server.close() };
}
