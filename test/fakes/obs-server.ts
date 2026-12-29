import { createHash, randomBytes } from "node:crypto";
import type { ServerWebSocket } from "bun";
import { z } from "zod";

type Socket = ServerWebSocket<undefined>;

export type ReceivedMessage = { message: unknown; receivedAtMs: number };

type SceneChange = { sceneName: string; changedAtMs: number };

type ObsServerOptions = {
  port?: number;
  scenes?: string[];
  password?: string;
  onMessage?: (received: ReceivedMessage) => void;
};

type Outcome = { code: number; comment?: string; responseData?: object };

const host = "127.0.0.1";
const rpcVersion = 1;

const opcodes = { hello: 0, identify: 1, identified: 2, request: 6, requestResponse: 7 } as const;

const closeCodes = {
  messageDecodeError: 4002,
  notIdentified: 4007,
  authenticationFailed: 4009,
  unsupportedRpcVersion: 4010,
} as const;

const statusCodes = {
  success: 100,
  unknownRequestType: 204,
  missingRequestField: 300,
  resourceNotFound: 600,
} as const;

const identifySchema = z.object({
  op: z.literal(opcodes.identify),
  d: z.object({ rpcVersion: z.int(), authentication: z.string().optional() }),
});

const requestSchema = z.object({
  op: z.literal(opcodes.request),
  d: z.object({
    requestType: z.string(),
    requestId: z.string(),
    requestData: z.object({ sceneName: z.string().optional() }).optional(),
  }),
});

const messageSchema = z.discriminatedUnion("op", [identifySchema, requestSchema]);

type Identify = z.infer<typeof identifySchema>["d"];
type Request = z.infer<typeof requestSchema>["d"];

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function sha256(text: string): string {
  return createHash("sha256").update(text).digest("base64");
}

export function startObsServer({
  port = 0,
  scenes: firstScenes = ["worship", "preach", "black"],
  password = "",
  onMessage,
}: ObsServerOptions = {}) {
  let scenes = firstScenes;
  let programScene = scenes[0] ?? null;
  const sceneChanges: SceneChange[] = [];
  const log: ReceivedMessage[] = [];
  const salt = randomBytes(32).toString("base64");
  const challenges = new Map<Socket, string>();
  const identified = new Set<Socket>();

  function send(socket: Socket, op: number, d: object): void {
    socket.send(JSON.stringify({ op, d }));
  }

  function greet(socket: Socket): void {
    const versions = { obsStudioVersion: "30.2.2", obsWebSocketVersion: "5.5.2", rpcVersion };
    if (password === "") {
      send(socket, opcodes.hello, versions);
      return;
    }
    const challenge = randomBytes(32).toString("base64");
    challenges.set(socket, challenge);
    send(socket, opcodes.hello, { ...versions, authentication: { challenge, salt } });
  }

  function isAuthentic(socket: Socket, authentication: string | undefined): boolean {
    const challenge = challenges.get(socket);
    return (
      challenge === undefined || authentication === sha256(sha256(password + salt) + challenge)
    );
  }

  function identify(socket: Socket, { rpcVersion: version, authentication }: Identify): void {
    if (version !== rpcVersion) {
      socket.close(closeCodes.unsupportedRpcVersion, "Unsupported RPC version");
      return;
    }
    if (!isAuthentic(socket, authentication)) {
      socket.close(closeCodes.authenticationFailed, "Authentication failed");
      return;
    }
    identified.add(socket);
    send(socket, opcodes.identified, { negotiatedRpcVersion: rpcVersion });
  }

  function setProgramScene(sceneName: string | undefined): Outcome {
    if (sceneName === undefined) {
      return { code: statusCodes.missingRequestField, comment: "The field sceneName is missing" };
    }
    if (!scenes.includes(sceneName)) {
      return { code: statusCodes.resourceNotFound, comment: `No scene has the name ${sceneName}` };
    }
    programScene = sceneName;
    sceneChanges.push({ sceneName, changedAtMs: performance.now() });
    return { code: statusCodes.success };
  }

  function listScenes(): Outcome {
    const fromBottomToTop = scenes
      .toReversed()
      .map((sceneName, sceneIndex) => ({ sceneName, sceneIndex }));
    return {
      code: statusCodes.success,
      responseData: {
        currentProgramSceneName: programScene,
        currentPreviewSceneName: null,
        scenes: fromBottomToTop,
      },
    };
  }

  function run({ requestType, requestData }: Request): Outcome {
    switch (requestType) {
      case "SetCurrentProgramScene":
        return setProgramScene(requestData?.sceneName);
      case "GetSceneList":
        return listScenes();
      default:
        return { code: statusCodes.unknownRequestType, comment: "The request type is unknown" };
    }
  }

  function answerRequest(socket: Socket, request: Request): void {
    if (!identified.has(socket)) {
      socket.close(closeCodes.notIdentified, "Not identified");
      return;
    }
    const { requestType, requestId } = request;
    const { code, comment, responseData } = run(request);
    const requestStatus = { result: code === statusCodes.success, code, comment };
    send(socket, opcodes.requestResponse, { requestType, requestId, requestStatus, responseData });
  }

  const server = Bun.serve({
    hostname: host,
    port,
    fetch: (request, bunServer) =>
      bunServer.upgrade(request) ? undefined : new Response("WebSocket only", { status: 426 }),
    websocket: {
      open: greet,
      message(socket: Socket, data) {
        const message = parseJson(String(data));
        const received = { message, receivedAtMs: performance.now() };
        log.push(received);
        onMessage?.(received);
        const parsed = messageSchema.safeParse(message);
        if (!parsed.success) {
          socket.close(closeCodes.messageDecodeError, "Message decode error");
          return;
        }
        switch (parsed.data.op) {
          case opcodes.identify:
            identify(socket, parsed.data.d);
            return;
          case opcodes.request:
            answerRequest(socket, parsed.data.d);
            return;
        }
      },
      close(socket: Socket) {
        challenges.delete(socket);
        identified.delete(socket);
      },
    },
  });

  return {
    port: Number(server.url.port),
    log: (): readonly ReceivedMessage[] => [...log],
    programScene: (): string | null => programScene,
    sceneChanges: (): readonly SceneChange[] => [...sceneChanges],
    scenes: (): readonly string[] => [...scenes],
    setScenes(nextScenes: string[]): void {
      scenes = nextScenes;
    },
    stop: (): Promise<void> => server.stop(true),
  };
}
