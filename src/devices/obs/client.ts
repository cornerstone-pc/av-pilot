import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";

type ObsClientOptions = { host: string; port: number; password: string; timeoutMs?: number };

type ObsError =
  | { kind: "wrong-password" }
  | { kind: "unknown-scene"; sceneName: string }
  | { kind: "connection-failed"; reason: string }
  | { kind: "timeout"; timeoutMs: number }
  | { kind: "request-failed"; code: number; comment: string | undefined }
  | { kind: "unexpected-reply"; message: string };

type Failure = { ok: false; error: ObsError };

type ReadResult<Value> = { ok: true; value: Value } | Failure;

type CommandResult = { ok: true } | Failure;

type ObsRequest = { requestType: string; requestData?: object };

type Exchange = { obsStudioVersion: string | undefined; responseData: unknown };

const rpcVersion = 1;
const noEvents = 0;
const authenticationFailed = 4009;
const resourceNotFound = 600;

const opcodes = { hello: 0, identify: 1, identified: 2, request: 6, requestResponse: 7 } as const;

const challengeSchema = z.object({ challenge: z.string(), salt: z.string() });

const messageSchema = z.discriminatedUnion("op", [
  z.object({
    op: z.literal(opcodes.hello),
    d: z.object({
      obsStudioVersion: z.string().optional(),
      authentication: challengeSchema.optional(),
    }),
  }),
  z.object({ op: z.literal(opcodes.identified) }),
  z.object({
    op: z.literal(opcodes.requestResponse),
    d: z.object({
      requestStatus: z.object({
        result: z.boolean(),
        code: z.int(),
        comment: z.string().optional(),
      }),
      responseData: z.unknown().optional(),
    }),
  }),
]);

const sceneListSchema = z.object({
  scenes: z.array(z.object({ sceneName: z.string(), sceneIndex: z.int() })),
});

function parseMessage(text: string): z.infer<typeof messageSchema> | undefined {
  try {
    return messageSchema.safeParse(JSON.parse(text)).data;
  } catch {
    return undefined;
  }
}

function sha256(text: string): string {
  return createHash("sha256").update(text).digest("base64");
}

function authenticationString(
  password: string,
  { challenge, salt }: z.infer<typeof challengeSchema>,
): string {
  return sha256(sha256(password + salt) + challenge);
}

function errorOfClose(code: number, reason: string): ObsError {
  if (code === authenticationFailed) {
    return { kind: "wrong-password" };
  }
  const detail = reason === "" ? "" : `: ${reason}`;
  return { kind: "connection-failed", reason: `close code ${code}${detail}` };
}

export function createObsClient({ host, port, password, timeoutMs = 2000 }: ObsClientOptions) {
  function exchange(request?: ObsRequest): Promise<ReadResult<Exchange>> {
    return new Promise((resolve) => {
      const socket = new WebSocket(`ws://${host}:${port}`);
      let obsStudioVersion: string | undefined;

      function finish(result: ReadResult<Exchange>): void {
        clearTimeout(timer);
        resolve(result);
        socket.close();
      }

      function fail(error: ObsError): void {
        finish({ ok: false, error });
      }

      function send(op: number, d: object): void {
        socket.send(JSON.stringify({ op, d }));
      }

      const timer = setTimeout(() => fail({ kind: "timeout", timeoutMs }), timeoutMs);
      socket.addEventListener("close", ({ code, reason }) => fail(errorOfClose(code, reason)));
      socket.addEventListener("message", ({ data }) => {
        const text = String(data);
        const message = parseMessage(text);
        switch (message?.op) {
          case opcodes.hello: {
            const { authentication } = message.d;
            ({ obsStudioVersion } = message.d);
            send(opcodes.identify, {
              rpcVersion,
              eventSubscriptions: noEvents,
              authentication: authentication && authenticationString(password, authentication),
            });
            return;
          }
          case opcodes.identified:
            if (request === undefined) {
              finish({ ok: true, value: { obsStudioVersion, responseData: undefined } });
              return;
            }
            send(opcodes.request, { ...request, requestId: randomUUID() });
            return;
          case opcodes.requestResponse: {
            const { requestStatus, responseData } = message.d;
            const { result, code, comment } = requestStatus;
            if (result) {
              finish({ ok: true, value: { obsStudioVersion, responseData } });
              return;
            }
            fail({ kind: "request-failed", code, comment });
            return;
          }
          case undefined:
            fail({ kind: "unexpected-reply", message: text });
            return;
        }
      });
    });
  }

  async function setScene(sceneName: string): Promise<CommandResult> {
    const result = await exchange({
      requestType: "SetCurrentProgramScene",
      requestData: { sceneName },
    });
    if (result.ok) {
      return { ok: true };
    }
    const { error } = result;
    return error.kind === "request-failed" && error.code === resourceNotFound
      ? { ok: false, error: { kind: "unknown-scene", sceneName } }
      : result;
  }

  async function listScenes(): Promise<ReadResult<string[]>> {
    const result = await exchange({ requestType: "GetSceneList" });
    if (!result.ok) {
      return result;
    }
    const { responseData } = result.value;
    const sceneList = sceneListSchema.safeParse(responseData);
    if (!sceneList.success) {
      const message = JSON.stringify(responseData) ?? "";
      return { ok: false, error: { kind: "unexpected-reply", message } };
    }
    const fromTopToBottom = sceneList.data.scenes.toSorted(
      (left, right) => right.sceneIndex - left.sceneIndex,
    );
    return { ok: true, value: fromTopToBottom.map(({ sceneName }) => sceneName) };
  }

  async function testConnection(): Promise<ReadResult<{ obsStudioVersion: string | undefined }>> {
    const result = await exchange();
    return result.ok
      ? { ok: true, value: { obsStudioVersion: result.value.obsStudioVersion } }
      : result;
  }

  return { setScene, listScenes, testConnection };
}
