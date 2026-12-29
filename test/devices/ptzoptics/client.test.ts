import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { once } from "node:events";
import { createServer, type Socket } from "node:net";
import { setImmediate as nextLoopTurn } from "node:timers/promises";
import { createPtzOpticsClient } from "../../../src/devices/ptzoptics";
import { openTcpClient } from "../../fakes/clients";
import { startPtzOpticsServer } from "../../fakes/ptzoptics-server";

const host = "127.0.0.1";

function bytes(hex: string): Buffer {
  return Buffer.from(hex.replaceAll(" ", ""), "hex");
}

describe("the client with the camera fake", () => {
  let camera: Awaited<ReturnType<typeof startPtzOpticsServer>>;

  function connectClient() {
    return createPtzOpticsClient({ host, port: camera.tcpPort });
  }

  beforeEach(async () => {
    camera = await startPtzOpticsServer();
  });

  afterEach(async () => {
    await camera.stop();
  });

  it("recalls preset 5", async () => {
    expect(await connectClient().recallPreset(5)).toEqual({ ok: true });

    expect(camera.log()).toMatchObject([{ transport: "tcp", raw: bytes("81 01 04 3F 02 05 FF") }]);
    expect(camera.state().lastPreset).toBe(5);
  });

  it("saves the position as preset 5", async () => {
    const remote = await openTcpClient(camera.tcpPort);
    remote.send(bytes("81 01 06 02 18 14 0F 06 07 00 00 05 01 00 FF"));
    await remote.receive(6);
    await remote.close();

    expect(await connectClient().savePreset(5)).toEqual({ ok: true });

    expect(camera.log().at(-1)).toMatchObject({ raw: bytes("81 01 04 3F 01 05 FF") });
    expect(camera.state().presets).toEqual(new Map([[5, { pan: -0x0990, tilt: 0x0510, zoom: 0 }]]));
  });

  it("tests the connection with an inquiry only", async () => {
    expect(await connectClient().testConnection()).toEqual({ ok: true });

    expect(camera.log()).toMatchObject([
      { raw: bytes("81 09 04 00 FF"), command: { kind: "power-inquiry" } },
    ]);
  });

  it.each([0, 89])("accepts preset %d at the end of the range", async (preset) => {
    expect(await connectClient().recallPreset(preset)).toEqual({ ok: true });
    expect(camera.state().lastPreset).toBe(preset);
  });
});

it("reports a refused connection", async () => {
  const camera = await startPtzOpticsServer();
  await camera.stop();

  const client = createPtzOpticsClient({ host, port: camera.tcpPort });

  expect(await client.recallPreset(5)).toEqual({
    ok: false,
    error: { kind: "connection-failed", reason: "ECONNREFUSED" },
  });
});

describe("the client with a scripted server", () => {
  let server: ReturnType<typeof createServer>;
  let connectionCloses: Promise<unknown>[];

  async function startServer(answer: (connection: Socket) => unknown): Promise<number> {
    server.on("connection", (connection) => {
      connectionCloses.push(once(connection, "close"));
      connection.once("data", () => answer(connection));
    });
    server.listen(0, host);
    await once(server, "listening");
    const address = server.address();
    if (address === null || typeof address === "string") {
      throw new Error("The server has no network port");
    }
    return address.port;
  }

  beforeEach(() => {
    server = createServer();
    connectionCloses = [];
  });

  afterEach(async () => {
    const closed = once(server, "close");
    server.close();
    await closed;
  });

  it("times out without a reply and closes the socket", async () => {
    const port = await startServer(() => {});

    const result = await createPtzOpticsClient({ host, port, timeoutMs: 100 }).recallPreset(5);

    expect(result).toEqual({ ok: false, error: { kind: "timeout", timeoutMs: 100 } });
    expect(connectionCloses).toHaveLength(1);
    await Promise.all(connectionCloses);
  });

  it("joins an ACK from two chunks and closes the socket", async () => {
    const port = await startServer(async (connection) => {
      connection.setNoDelay(true);
      connection.write(bytes("90"));
      await nextLoopTurn();
      await nextLoopTurn();
      connection.write(bytes("41 FF"));
    });

    expect(await createPtzOpticsClient({ host, port }).recallPreset(5)).toEqual({ ok: true });
    expect(connectionCloses).toHaveLength(1);
    await Promise.all(connectionCloses);
  });

  it.each([
    ["a syntax error", "90 60 02 FF", { kind: "syntax-error" }],
    ["a command that cannot run", "90 61 41 FF", { kind: "not-executable" }],
    ["an unknown reply", "90 60 03 FF", { kind: "unexpected-reply", hex: "906003ff" }],
  ] as const)("reports %s", async (_case, reply, error) => {
    const port = await startServer((connection) => connection.write(bytes(reply)));

    expect(await createPtzOpticsClient({ host, port }).recallPreset(5)).toEqual({
      ok: false,
      error,
    });
  });

  it.each([
    ["an ACK before an error", "90 41 FF 90 61 41 FF"],
    ["a Completion without an ACK", "90 51 FF"],
  ])("accepts %s", async (_case, reply) => {
    const port = await startServer((connection) => connection.write(bytes(reply)));

    expect(await createPtzOpticsClient({ host, port }).recallPreset(5)).toEqual({ ok: true });
  });

  it("reports a connection that closes before the reply", async () => {
    const port = await startServer((connection) => connection.end());

    expect(await createPtzOpticsClient({ host, port }).recallPreset(5)).toEqual({
      ok: false,
      error: { kind: "connection-failed", reason: "closed before a reply" },
    });
  });

  it.each([
    ["an error of the camera", "90 60 02 FF", { ok: true }],
    [
      "a reply that is not VISCA",
      "FF",
      { ok: false, error: { kind: "unexpected-reply", hex: "ff" } },
    ],
  ] as const)("tests the connection with %s", async (_case, reply, result) => {
    const port = await startServer((connection) => connection.write(bytes(reply)));

    expect(await createPtzOpticsClient({ host, port }).testConnection()).toEqual(result);
  });

  it.each([90, -1, 1.5, Number.NaN])("opens no socket for preset %p", async (preset) => {
    const port = await startServer((connection) => connection.write(bytes("90 41 FF")));
    const client = createPtzOpticsClient({ host, port });
    const invalid = { ok: false, error: { kind: "invalid-preset", preset } } as const;

    expect(await client.recallPreset(preset)).toEqual(invalid);
    expect(await client.savePreset(preset)).toEqual(invalid);

    expect(await client.recallPreset(5)).toEqual({ ok: true });
    expect(connectionCloses).toHaveLength(1);
  });
});
