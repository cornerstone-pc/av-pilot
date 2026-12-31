import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { once } from "node:events";
import { createServer, type Socket } from "node:net";
import { setImmediate as nextLoopTurn, setTimeout as sleep } from "node:timers/promises";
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

describe("recallPresetUntilStop with the camera fake", () => {
  const moveMs = 300;
  const sampleIntervalMs = 40;
  const minimumMoveMs = 100;
  const limitMs = 1000;
  const timerToleranceMs = 5;
  let camera: Awaited<ReturnType<typeof startPtzOpticsServer>>;

  async function startCamera(options: Parameters<typeof startPtzOpticsServer>[0]) {
    camera = await startPtzOpticsServer(options);
    return createPtzOpticsClient({
      host,
      port: camera.tcpPort,
      sampleIntervalMs,
      minimumMoveMs,
    });
  }

  async function startMove(
    client: ReturnType<typeof createPtzOpticsClient>,
    preset: number,
    moveLimitMs = limitMs,
  ) {
    const move = await client.recallPresetUntilStop(preset, moveLimitMs);
    if (!move.ok) {
      throw new Error(`The recall failed: ${move.error.kind}`);
    }
    return move;
  }

  function packets(): string[] {
    return camera.log().flatMap((entry) => ("raw" in entry ? [entry.raw.toString("hex")] : []));
  }

  afterEach(async () => {
    await camera.stop();
  });

  it("completion-at-end: ends at the Completion", async () => {
    const client = await startCamera({ moveMs, answersPosition: false });
    const startedAtMs = performance.now();

    const { moveEnd } = await startMove(client, 5);
    expect(performance.now() - startedAtMs).toBeLessThan(moveMs / 2);
    const end = await moveEnd;

    expect(end).toMatchObject({ cause: "completion", firstPositionChangeMs: undefined });
    expect(end.completionMs).toBeGreaterThanOrEqual(moveMs - timerToleranceMs);
    expect(end.ackMs).toBeLessThan(moveMs / 2);
    expect(end.endMs).toBeLessThan(limitMs);
  });

  it("position: ends when the position stops", async () => {
    const client = await startCamera({ moveMs, completion: "never" });

    const { moveEnd } = await startMove(client, 5);
    const end = await moveEnd;

    expect(end).toMatchObject({ cause: "position", completionMs: undefined });
    expect(end.firstPositionChangeMs).toBeLessThan(moveMs);
    expect(end.endMs).toBeGreaterThanOrEqual(moveMs);
    expect(end.endMs).toBeLessThan(limitMs);
    const [recall, ...inquiries] = packets();
    expect(recall).toBe("8101043f0205ff");
    expect(inquiries.length).toBeGreaterThanOrEqual(6);
    expect(inquiries.length).toBeLessThanOrEqual(2 * Math.ceil(end.endMs / sampleIntervalMs) + 2);
    expect(inquiries).toEqual(
      inquiries.map((_, index) => (index % 2 === 0 ? "81090612ff" : "81090447ff")),
    );
  });

  it("early-completion-with-position: waits for the position", async () => {
    const client = await startCamera({ moveMs, completion: "at-once" });

    const { moveEnd } = await startMove(client, 5);
    const end = await moveEnd;

    expect(end.cause).toBe("position");
    expect(end.completionMs).toBeLessThan(minimumMoveMs);
    expect(end.endMs).toBeGreaterThanOrEqual(moveMs);
    expect(end.endMs).toBeLessThan(limitMs);
  });

  it("early-completion-no-position: ends at the limit", async () => {
    const client = await startCamera({ moveMs, completion: "at-once", answersPosition: false });

    const { moveEnd } = await startMove(client, 5, 400);
    const end = await moveEnd;

    expect(end).toMatchObject({ cause: "limit", firstPositionChangeMs: undefined });
    expect(end.completionMs).toBeLessThan(minimumMoveMs);
    expect(end.endMs).toBeGreaterThanOrEqual(400 - timerToleranceMs);
  });

  it("early-completion-same-position: ends at the limit", async () => {
    const client = await startCamera({ completion: "at-once" });
    await client.recallPreset(5);

    const { moveEnd } = await startMove(client, 5, 400);
    const end = await moveEnd;

    expect(end).toMatchObject({ cause: "limit", firstPositionChangeMs: undefined });
    expect(end.completionMs).toBeLessThan(minimumMoveMs);
    expect(end.endMs).toBeGreaterThanOrEqual(400 - timerToleranceMs);
  });

  it("completion-at-end-with-position: ends at the Completion when the position stops", async () => {
    const client = await startCamera({ moveMs });

    const { moveEnd } = await startMove(client, 5);
    const end = await moveEnd;

    expect(end.cause).toBe("completion");
    expect(end.completionMs).toBeGreaterThanOrEqual(moveMs - timerToleranceMs);
    expect(end.firstPositionChangeMs).toBeLessThan(moveMs);
    expect(end.endMs).toBeLessThan(limitMs);
  });

  it("superseded: each move reports its own end", async () => {
    const client = await startCamera({ moveMs, answersPosition: false });
    const first = await startMove(client, 5);
    await sleep(moveMs / 2);
    const second = await startMove(client, 6);

    const firstEnd = await first.moveEnd;
    const secondEnd = await second.moveEnd;

    expect(firstEnd.cause).toBe("completion");
    expect(firstEnd.endMs).toBeLessThan(moveMs);
    expect(secondEnd.cause).toBe("completion");
    expect(secondEnd.endMs).toBeGreaterThanOrEqual(moveMs - timerToleranceMs);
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

  it("silent: ends at the limit and closes the connection", async () => {
    const port = await startServer((connection) => connection.write(bytes("90 41 FF")));

    const move = await createPtzOpticsClient({ host, port }).recallPresetUntilStop(5, 300);

    expect(move).toMatchObject({ ok: true });
    const end = move.ok ? await move.moveEnd : undefined;
    expect(end).toMatchObject({
      cause: "limit",
      completionMs: undefined,
      firstPositionChangeMs: undefined,
    });
    expect(end?.endMs).toBeGreaterThanOrEqual(295);
    expect(connectionCloses).toHaveLength(1);
    await Promise.all(connectionCloses);
  });

  it("ignores the Completion of another socket number", async () => {
    const port = await startServer(async (connection) => {
      connection.write(bytes("90 42 FF"));
      await sleep(50);
      connection.write(bytes("90 51 FF"));
      await sleep(100);
      connection.write(bytes("90 52 FF"));
    });
    const client = createPtzOpticsClient({ host, port, minimumMoveMs: 0 });

    const move = await client.recallPresetUntilStop(5, 1000);

    const end = move.ok ? await move.moveEnd : undefined;
    expect(end).toMatchObject({ cause: "completion" });
    expect(end?.completionMs).toBeGreaterThanOrEqual(100);
  });

  it("waits for the limit when the camera closes the connection in the move", async () => {
    const port = await startServer((connection) => connection.end(bytes("90 41 FF")));

    const move = await createPtzOpticsClient({ host, port }).recallPresetUntilStop(5, 300);

    const end = move.ok ? await move.moveEnd : undefined;
    expect(end).toMatchObject({ cause: "limit" });
    expect(end?.endMs).toBeGreaterThanOrEqual(295);
  });

  it.each([
    ["refused", "90 60 41 FF", { kind: "not-executable" }],
    ["a syntax error", "90 60 02 FF", { kind: "syntax-error" }],
  ] as const)("%s: reports the error and waits for no move end", async (_case, reply, error) => {
    const port = await startServer((connection) => connection.write(bytes(reply)));

    const move = await createPtzOpticsClient({ host, port }).recallPresetUntilStop(5, 60_000);

    expect(move).toEqual({ ok: false, error });
    await Promise.all(connectionCloses);
  });

  it("reports a move with no ACK", async () => {
    const port = await startServer(() => {});
    const client = createPtzOpticsClient({ host, port, timeoutMs: 100 });

    expect(await client.recallPresetUntilStop(5, 60_000)).toEqual({
      ok: false,
      error: { kind: "timeout", timeoutMs: 100 },
    });
    expect(await client.recallPresetUntilStop(90, 60_000)).toEqual({
      ok: false,
      error: { kind: "invalid-preset", preset: 90 },
    });
    expect(connectionCloses).toHaveLength(1);
    await Promise.all(connectionCloses);
  });
});
