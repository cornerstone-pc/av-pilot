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
