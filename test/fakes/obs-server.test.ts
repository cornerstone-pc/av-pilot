import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { createHash } from "node:crypto";
import { z } from "zod";
import { openWebSocketClient } from "./clients";
import { startObsServer } from "./obs-server";

type Server = ReturnType<typeof startObsServer>;
type Client = Awaited<ReturnType<typeof openWebSocketClient>>;

const identify = { op: 1, d: { rpcVersion: 1 } };
const identified = { op: 2, d: { negotiatedRpcVersion: 1 } };

const challengedHelloSchema = z.object({
  d: z.object({ authentication: z.object({ challenge: z.string(), salt: z.string() }) }),
});

function sha256(text: string): string {
  return createHash("sha256").update(text).digest("base64");
}

function request(requestType: string, requestData?: object) {
  return { op: 6, d: { requestType, requestId: "request-1", requestData } };
}

function response(requestType: string, requestStatus: object, responseData?: object) {
  const data = { requestType, requestId: "request-1", requestStatus };
  return { op: 7, d: responseData === undefined ? data : { ...data, responseData } };
}

describe("startObsServer", () => {
  let server: Server;
  let client: Client;

  beforeEach(async () => {
    server = startObsServer({ scenes: ["worship", "preach", "black"] });
    client = await openWebSocketClient(server.port);
  });

  afterEach(async () => {
    await client.close();
    await server.stop();
  });

  async function signIn(): Promise<void> {
    await client.receive();
    client.send(identify);
    expect(await client.receive()).toEqual(identified);
  }

  it("sends Hello with no challenge when it has no password", async () => {
    expect(await client.receive()).toEqual({
      op: 0,
      d: {
        obsStudioVersion: expect.any(String),
        obsWebSocketVersion: expect.any(String),
        rpcVersion: 1,
      },
    });
  });

  it("sets the program scene", async () => {
    expect(server.programScene()).toBe("worship");
    await signIn();

    client.send(request("SetCurrentProgramScene", { sceneName: "preach" }));

    expect(await client.receive()).toEqual(
      response("SetCurrentProgramScene", { result: true, code: 100 }),
    );
    expect(server.programScene()).toBe("preach");
  });

  it("lists the scenes from the bottom of the OBS list to the top", async () => {
    await signIn();

    client.send(request("GetSceneList"));

    expect(await client.receive()).toEqual(
      response(
        "GetSceneList",
        { result: true, code: 100 },
        {
          currentProgramSceneName: "worship",
          currentPreviewSceneName: null,
          scenes: [
            { sceneName: "black", sceneIndex: 0 },
            { sceneName: "preach", sceneIndex: 1 },
            { sceneName: "worship", sceneIndex: 2 },
          ],
        },
      ),
    );
    expect(server.scenes()).toEqual(["worship", "preach", "black"]);
  });

  it.each([
    ["an unknown scene", "SetCurrentProgramScene", { sceneName: "lobby" }, 600],
    ["a missing scene name", "SetCurrentProgramScene", {}, 300],
    ["an unknown request", "MakeCoffee", undefined, 204],
  ])("refuses %s", async (_case, requestType, requestData, code) => {
    await signIn();

    client.send(request(requestType, requestData));

    expect(await client.receive()).toEqual(
      response(requestType, { result: false, code, comment: expect.any(String) }),
    );
    expect(server.programScene()).toBe("worship");
  });

  it("records each change of the program scene", async () => {
    await signIn();
    for (const sceneName of ["black", "lobby", "preach"]) {
      client.send(request("SetCurrentProgramScene", { sceneName }));
      await client.receive();
    }

    const changes = server.sceneChanges();
    expect(changes.map(({ sceneName }) => sceneName)).toEqual(["black", "preach"]);
    const [blackAtMs = 0, preachAtMs = 0] = changes.map(({ changedAtMs }) => changedAtMs);
    expect(preachAtMs).toBeGreaterThan(blackAtMs);
  });

  it("refuses a scene that OBS no longer has", async () => {
    server.setScenes(["worship", "black"]);
    await signIn();

    client.send(request("SetCurrentProgramScene", { sceneName: "preach" }));

    expect(await client.receive()).toMatchObject({ d: { requestStatus: { code: 600 } } });
    expect(server.scenes()).toEqual(["worship", "black"]);
  });

  it("closes with 4007 for a request before Identify", async () => {
    client.send(request("GetSceneList"));

    expect(await client.closeCode).toBe(4007);
  });

  it("closes with 4010 for an RPC version that it does not know", async () => {
    client.send({ op: 1, d: { rpcVersion: 2 } });

    expect(await client.closeCode).toBe(4010);
  });

  it.each(["not JSON", '{"op":99,"d":{}}'])("closes with 4002 for %s", async (text) => {
    client.sendText(text);

    expect(await client.closeCode).toBe(4002);
  });

  it("logs each message that it receives", async () => {
    await signIn();
    client.send(request("GetSceneList"));
    await client.receive();

    expect(server.log().map(({ message }) => message)).toEqual([
      identify,
      { op: 6, d: { requestType: "GetSceneList", requestId: "request-1" } },
    ]);
  });
});

describe("startObsServer with a password", () => {
  const password = "booth-password";
  let server: Server;
  let client: Client;

  beforeEach(async () => {
    server = startObsServer({ password });
    client = await openWebSocketClient(server.port);
  });

  afterEach(async () => {
    await client.close();
    await server.stop();
  });

  async function identifyWith(candidate: string): Promise<void> {
    const { challenge, salt } = challengedHelloSchema.parse(await client.receive()).d
      .authentication;
    const authentication = sha256(sha256(candidate + salt) + challenge);
    client.send({ op: 1, d: { rpcVersion: 1, authentication } });
  }

  it("accepts the correct password", async () => {
    await identifyWith(password);

    expect(await client.receive()).toEqual(identified);
  });

  it("closes with 4009 for a wrong password", async () => {
    await identifyWith("wrong");

    expect(await client.closeCode).toBe(4009);
  });

  it("closes with 4009 for a missing authentication string", async () => {
    client.send(identify);

    expect(await client.closeCode).toBe(4009);
  });
});

it("listens on a fixed port and reports each message", async () => {
  const earlier = startObsServer();
  await earlier.stop();
  const messages: unknown[] = [];

  const server = startObsServer({
    port: earlier.port,
    onMessage: ({ message }) => messages.push(message),
  });
  const client = await openWebSocketClient(earlier.port);
  await client.receive();
  client.send(identify);
  await client.receive();

  expect(server.port).toBe(earlier.port);
  expect(messages).toEqual([identify]);
  await client.close();
  await server.stop();
});
