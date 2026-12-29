import { createSocket } from "node:dgram";
import { once } from "node:events";
import { connect } from "node:net";

const host = "127.0.0.1";

export async function openUdpClient(port: number) {
  const socket = createSocket("udp4");
  const received: Buffer[] = [];
  socket.on("message", (packet) => received.push(packet));
  socket.bind(0, host);
  await once(socket, "listening");

  return {
    send: (packet: Buffer): void => socket.send(packet, port, host),
    async receive(): Promise<Buffer> {
      let packet = received.shift();
      while (packet === undefined) {
        await once(socket, "message");
        packet = received.shift();
      }
      return packet;
    },
    async close(): Promise<void> {
      const closed = once(socket, "close");
      socket.close();
      await closed;
    },
  };
}

export async function openSilentUdpServer() {
  const socket = createSocket("udp4");
  socket.bind(0, host);
  await once(socket, "listening");

  return {
    port: socket.address().port,
    async close(): Promise<void> {
      const closed = once(socket, "close");
      socket.close();
      await closed;
    },
  };
}

export function openSilentWebSocketServer() {
  const disconnected = Promise.withResolvers<void>();
  const server = Bun.serve({
    hostname: host,
    port: 0,
    fetch: (request, bunServer) =>
      bunServer.upgrade(request) ? undefined : new Response("WebSocket only", { status: 426 }),
    websocket: { message() {}, close: () => disconnected.resolve() },
  });

  return {
    port: Number(server.url.port),
    disconnected: disconnected.promise,
    close: (): Promise<void> => server.stop(true),
  };
}

export async function openWebSocketClient(port: number) {
  const socket = new WebSocket(`ws://${host}:${port}`);
  const received: unknown[] = [];
  socket.addEventListener("message", ({ data }) => received.push(JSON.parse(String(data))));
  const closeCode = new Promise<number>((resolve) => {
    socket.addEventListener("close", ({ code }) => resolve(code));
  });
  await once(socket, "open");

  return {
    closeCode,
    send: (message: object): void => socket.send(JSON.stringify(message)),
    sendText: (text: string): void => socket.send(text),
    async receive(): Promise<unknown> {
      while (received.length === 0) {
        await once(socket, "message");
      }
      return received.shift();
    },
    async close(): Promise<void> {
      socket.close();
      await closeCode;
    },
  };
}

export async function openTcpClient(port: number) {
  const socket = connect(port, host);
  let received = Buffer.alloc(0);
  socket.on("data", (chunk: Buffer) => {
    received = Buffer.concat([received, chunk]);
  });
  const closed = once(socket, "close");
  await once(socket, "connect");

  return {
    closed,
    send: (bytes: Buffer): boolean => socket.write(bytes),
    async receive(length: number): Promise<Buffer> {
      while (received.length < length) {
        await once(socket, "data");
      }
      const bytes = received.subarray(0, length);
      received = received.subarray(length);
      return bytes;
    },
    async close(): Promise<void> {
      socket.destroy();
      await closed;
    },
  };
}
