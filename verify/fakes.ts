import { createSocket } from "node:dgram";
import { once } from "node:events";
import { createServer } from "node:net";
import { startObsServer, type ReceivedMessage } from "../test/fakes/obs-server";
import { startPtzOpticsServer, type LogEntry } from "../test/fakes/ptzoptics-server";
import { startSpotifyServer, type ReceivedRequest } from "../test/fakes/spotify-server";
import { startX32Server, type ReceivedPacket } from "../test/fakes/x32-server";
import { loopbackHost } from "./device-host";

type FakePorts = {
  x32Udp: number;
  cameraTcp: number;
  cameraUdp: number;
  cameraHttp: number;
  spotifyHttp: number;
  obsWs: number;
};

export const fixedPorts: FakePorts = {
  x32Udp: 10023,
  cameraTcp: 5678,
  cameraUdp: 1259,
  cameraHttp: 8080,
  spotifyHttp: 8765,
  obsWs: 4456,
};

const cameraMoveMs = 1500;

export const scenes = [
  "intro",
  "preside",
  "silent prayer",
  "camera only",
  "praise",
  "preach",
  "PowerPoint only",
  "outro",
  "black",
];

export const playlists = [
  {
    id: "OfferingPlaylist000001",
    name: "Offering Playlist",
    tracks: [
      { uri: "spotify:track:OfferingSong0000000001", name: "Offering Song 1", durationMs: 240_000 },
      { uri: "spotify:track:OfferingSong0000000002", name: "Offering Song 2", durationMs: 180_000 },
      { uri: "spotify:track:OfferingSong0000000003", name: "Offering Song 3", durationMs: 200_000 },
    ],
  },
  {
    id: "GreetingPlaylist000001",
    name: "Greeting Playlist",
    tracks: [
      { uri: "spotify:track:GreetingSong0000000001", name: "Greeting Song 1", durationMs: 200_000 },
      { uri: "spotify:track:GreetingSong0000000002", name: "Greeting Song 2", durationMs: 220_000 },
    ],
  },
  {
    id: "ClosingPlaylist0000001",
    name: "Closing Playlist",
    tracks: [
      { uri: "spotify:track:ClosingSong00000000001", name: "Closing Song 1", durationMs: 230_000 },
    ],
  },
];

function describeX32Packet({ raw, decoded }: ReceivedPacket): string {
  if (decoded.kind === "malformed") {
    return `x32 udp malformed ${raw.toString("hex")}`;
  }
  const args = decoded.args.map(({ type, value }) => `${type}:${value}`);
  return ["x32 udp", decoded.address, ...args].join(" ");
}

function describeCameraPacket(entry: LogEntry): string {
  const content =
    entry.transport === "http" ? `${entry.method} ${entry.url}` : entry.raw.toString("hex");
  return ["camera", entry.transport, content, ...Object.values(entry.command)].join(" ");
}

function describeSpotifyRequest({ method, url, body }: ReceivedRequest): string {
  const content = url.startsWith("/v1/") ? body.replaceAll(/\s+/g, " ") : "";
  return ["spotify http", method, url, content].join(" ").trimEnd();
}

function describeObsMessage({ message }: ReceivedMessage): string {
  if (typeof message === "string") {
    return "obs ws malformed";
  }
  const content = JSON.stringify(message, (key, value: unknown) =>
    key === "authentication" ? undefined : value,
  );
  return `obs ws ${content}`;
}

async function assertFreePort(transport: "udp" | "tcp", port: number): Promise<void> {
  const server =
    transport === "udp"
      ? createSocket("udp4").bind(port, loopbackHost)
      : createServer().listen(port, loopbackHost);
  try {
    await once(server, "listening");
  } catch (error) {
    throw new Error(`The fakes cannot use ${transport} port ${port}. Is it in use?`, {
      cause: error,
    });
  }
  const closed = once(server, "close");
  server.close();
  await closed;
}

export async function startFakes(ports: FakePorts, print: (line: string) => void) {
  await assertFreePort("udp", ports.x32Udp);
  await assertFreePort("tcp", ports.cameraTcp);
  await assertFreePort("udp", ports.cameraUdp);
  await assertFreePort("tcp", ports.cameraHttp);
  await assertFreePort("tcp", ports.spotifyHttp);
  await assertFreePort("tcp", ports.obsWs);

  const x32 = await startX32Server({
    port: ports.x32Udp,
    onPacket: (packet) => print(describeX32Packet(packet)),
  });
  const camera = await startPtzOpticsServer({
    tcpPort: ports.cameraTcp,
    udpPort: ports.cameraUdp,
    httpPort: ports.cameraHttp,
    moveMs: cameraMoveMs,
    onPacket: (entry) => print(describeCameraPacket(entry)),
  });
  const spotify = await startSpotifyServer({
    port: ports.spotifyHttp,
    playlists,
    onRequest: (request) => print(describeSpotifyRequest(request)),
  });
  const obs = startObsServer({
    port: ports.obsWs,
    scenes,
    onMessage: (message) => print(describeObsMessage(message)),
  });
  print(`x32 udp listens on ${loopbackHost}:${x32.port}`);
  print(`camera tcp listens on ${loopbackHost}:${camera.tcpPort}`);
  print(`camera udp listens on ${loopbackHost}:${camera.udpPort}`);
  print(`camera http listens on ${loopbackHost}:${camera.httpPort}`);
  print(`spotify http listens on ${loopbackHost}:${spotify.port}`);
  print(`obs ws listens on ${loopbackHost}:${obs.port}`);

  return {
    ports: {
      x32Udp: x32.port,
      cameraTcp: camera.tcpPort,
      cameraUdp: camera.udpPort,
      cameraHttp: camera.httpPort,
      spotifyHttp: spotify.port,
      obsWs: obs.port,
    },
    async stop(): Promise<void> {
      await Promise.all([x32.stop(), camera.stop(), spotify.stop(), obs.stop()]);
    },
  };
}

async function main(): Promise<void> {
  const fakes = await startFakes(fixedPorts, (line) => console.log(line));
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.once(signal, () => void fakes.stop().finally(() => process.exit(0)));
  }
}

if (import.meta.main) {
  try {
    await main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
