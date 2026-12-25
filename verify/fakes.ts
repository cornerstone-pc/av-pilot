import { createSocket } from "node:dgram";
import { once } from "node:events";
import { createServer } from "node:net";
import { startPtzOpticsServer, type LogEntry } from "../test/fakes/ptzoptics-server";
import { startX32Server, type ReceivedPacket } from "../test/fakes/x32-server";
import { loopbackHost } from "./device-host";

type FakePorts = { x32Udp: number; cameraTcp: number; cameraUdp: number; cameraHttp: number };

export const fixedPorts: FakePorts = {
  x32Udp: 10023,
  cameraTcp: 5678,
  cameraUdp: 1259,
  cameraHttp: 8080,
};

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

  const x32 = await startX32Server({
    port: ports.x32Udp,
    onPacket: (packet) => print(describeX32Packet(packet)),
  });
  const camera = await startPtzOpticsServer({
    tcpPort: ports.cameraTcp,
    udpPort: ports.cameraUdp,
    httpPort: ports.cameraHttp,
    onPacket: (entry) => print(describeCameraPacket(entry)),
  });
  print(`x32 udp listens on ${loopbackHost}:${x32.port}`);
  print(`camera tcp listens on ${loopbackHost}:${camera.tcpPort}`);
  print(`camera udp listens on ${loopbackHost}:${camera.udpPort}`);
  print(`camera http listens on ${loopbackHost}:${camera.httpPort}`);

  return {
    ports: {
      x32Udp: x32.port,
      cameraTcp: camera.tcpPort,
      cameraUdp: camera.udpPort,
      cameraHttp: camera.httpPort,
    },
    async stop(): Promise<void> {
      await Promise.all([x32.stop(), camera.stop()]);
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
