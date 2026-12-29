import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import type { ServerWebSocket } from "bun";
import { createObsClient } from "../../../src/devices/obs";
import { openSilentWebSocketServer } from "../../fakes/clients";
import { startObsServer } from "../../fakes/obs-server";

const host = "127.0.0.1";

describe("the client with the OBS fake", () => {
  let obs: ReturnType<typeof startObsServer>;

  function connectClient() {
    return createObsClient({ host, port: obs.port, password: "" });
  }

  beforeEach(() => {
    obs = startObsServer({ scenes: ["worship", "preach", "black"] });
  });

  afterEach(async () => {
    await obs.stop();
  });

  it("sets the program scene with one request", async () => {
    expect(await connectClient().setScene("preach")).toEqual({ ok: true });

    expect(obs.log().map(({ message }) => message)).toEqual([
      { op: 1, d: { rpcVersion: 1, eventSubscriptions: 0 } },
      {
        op: 6,
        d: {
          requestType: "SetCurrentProgramScene",
          requestId: expect.any(String),
          requestData: { sceneName: "preach" },
        },
      },
    ]);
    expect(obs.programScene()).toBe("preach");
  });

  it("reports an unknown scene and keeps the program scene", async () => {
    expect(await connectClient().setScene("lobby")).toEqual({
      ok: false,
      error: { kind: "unknown-scene", sceneName: "lobby" },
    });
    expect(obs.programScene()).toBe("worship");
  });

  it("lists the scenes in the order that OBS shows", async () => {
    expect(await connectClient().listScenes()).toEqual({
      ok: true,
      value: ["worship", "preach", "black"],
    });
  });

  it("tests the connection with no request", async () => {
    expect(await connectClient().testConnection()).toEqual({
      ok: true,
      value: { obsStudioVersion: "30.2.2" },
    });

    expect(obs.log()).toMatchObject([{ message: { op: 1 } }]);
  });
});

describe("the client with a password", () => {
  let obs: ReturnType<typeof startObsServer>;

  beforeEach(() => {
    obs = startObsServer({ password: "booth-password" });
  });

  afterEach(async () => {
    await obs.stop();
  });

  it("signs in with the correct password", async () => {
    const client = createObsClient({ host, port: obs.port, password: "booth-password" });

    expect(await client.setScene("preach")).toEqual({ ok: true });
    expect(obs.programScene()).toBe("preach");
  });

  it.each(["wrong", ""])("reports the wrong password %p", async (password) => {
    const client = createObsClient({ host, port: obs.port, password });
    const refused = { ok: false, error: { kind: "wrong-password" } } as const;

    expect(await client.setScene("preach")).toEqual(refused);
    expect(await client.listScenes()).toEqual(refused);
    expect(await client.testConnection()).toEqual(refused);
  });
});

it("reports a refused connection", async () => {
  const obs = startObsServer();
  await obs.stop();

  const client = createObsClient({ host, port: obs.port, password: "" });

  expect(await client.setScene("preach")).toEqual({
    ok: false,
    error: { kind: "connection-failed", reason: "close code 1006" },
  });
});

it("times out with a silent server and closes the socket", async () => {
  const silent = openSilentWebSocketServer();
  const client = createObsClient({ host, port: silent.port, password: "", timeoutMs: 100 });

  expect(await client.setScene("preach")).toEqual({
    ok: false,
    error: { kind: "timeout", timeoutMs: 100 },
  });
  await silent.disconnected;
  await silent.close();
});

describe("the client with a scripted server", () => {
  type Step = (socket: ServerWebSocket<undefined>) => unknown;

  const servers: { stop: (closeActiveConnections: boolean) => Promise<void> }[] = [];
  let received: unknown[];

  function connectClient(...steps: Step[]) {
    const remaining = [...steps];
    const server = Bun.serve({
      hostname: host,
      port: 0,
      fetch: (request, bunServer) =>
        bunServer.upgrade(request) ? undefined : new Response("WebSocket only", { status: 426 }),
      websocket: {
        open(socket: ServerWebSocket<undefined>) {
          remaining.shift()?.(socket);
        },
        message(socket, data) {
          received.push(JSON.parse(String(data)));
          remaining.shift()?.(socket);
        },
      },
    });
    servers.push(server);
    return createObsClient({
      host,
      port: Number(server.url.port),
      password: "supersecretpassword",
    });
  }

  function reply(op: number, d: object): Step {
    return (socket) => socket.send(JSON.stringify({ op, d }));
  }

  const hello = reply(0, { obsWebSocketVersion: "5.1.0", rpcVersion: 1 });
  const identified = reply(2, { negotiatedRpcVersion: 1 });

  beforeEach(() => {
    received = [];
  });

  afterEach(async () => {
    await Promise.all(servers.splice(0).map((server) => server.stop(true)));
  });

  it("sends the authentication string that openssl gives for the same input", async () => {
    const authentication = {
      challenge: "+IxH4CnCiqpX1rM9scsNynZzbOe4KhDeYcTNS3PDaeY=",
      salt: "lM1GncleQOaCu9lT1yeUZhFYnqhsLLP1G5lAGo3ixaI=",
    };
    const client = connectClient(reply(0, { rpcVersion: 1, authentication }), identified);

    await client.testConnection();

    expect(received).toMatchObject([
      { op: 1, d: { authentication: "1Ct943GAT+6YQUUX47Ia/ncufilbe6+oD6lY+5kaCu4=" } },
    ]);
  });

  it("accepts a Hello with no OBS version", async () => {
    expect(await connectClient(hello, identified).testConnection()).toEqual({
      ok: true,
      value: { obsStudioVersion: undefined },
    });
  });

  it("reports the code and the comment of a failed request", async () => {
    const requestStatus = { result: false, code: 207, comment: "OBS is not ready" };
    const client = connectClient(hello, identified, reply(7, { requestStatus }));

    expect(await client.setScene("preach")).toEqual({
      ok: false,
      error: { kind: "request-failed", code: 207, comment: "OBS is not ready" },
    });
  });

  it("reports a close with another code", async () => {
    const client = connectClient(hello, (socket) => socket.close(4010, "Old RPC version"));

    expect(await client.setScene("preach")).toEqual({
      ok: false,
      error: { kind: "connection-failed", reason: "close code 4010: Old RPC version" },
    });
  });

  it.each(["not JSON", '{"op":99,"d":{}}'])("reports the unexpected reply %s", async (text) => {
    const client = connectClient((socket) => socket.send(text));

    expect(await client.setScene("preach")).toEqual({
      ok: false,
      error: { kind: "unexpected-reply", message: text },
    });
  });

  it("reports a scene list with an unknown shape", async () => {
    const requestStatus = { result: true, code: 100 };
    const responseData = { scenes: "none" };
    const client = connectClient(hello, identified, reply(7, { requestStatus, responseData }));

    expect(await client.listScenes()).toEqual({
      ok: false,
      error: { kind: "unexpected-reply", message: '{"scenes":"none"}' },
    });
  });
});
