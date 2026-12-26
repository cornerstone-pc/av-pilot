import { once } from "node:events";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { createSignIn, SignInResult } from "./sign-in";

type SignInClient = Pick<ReturnType<typeof createSignIn>, "startSignIn" | "finishSignIn">;

type BrowserSignInOptions = {
  client: SignInClient;
  openUrl: (url: string) => Promise<void>;
  onWrongState: () => void;
  port?: number;
  limitMs?: number;
};

export type BrowserSignInError =
  | Extract<SignInResult, { ok: false }>["error"]
  | { kind: "refused"; reason: string }
  | { kind: "no-callback"; limitMs: number }
  | { kind: "port-unavailable"; port: number; reason: string }
  | { kind: "failed"; reason: string }
  | { kind: "stopped" };

type Outcome = { ok: true } | { ok: false; error: BrowserSignInError };

const host = "127.0.0.1";
const callbackPort = 43821;
const callbackLimitMs = 5 * 60 * 1000;

function reasonOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function sendPage(response: ServerResponse, status: number, text: string): void {
  response
    .writeHead(status, { "Content-Type": "text/html; charset=utf-8", Connection: "close" })
    .end(`<!doctype html><title>AV Pilot</title><p>${text}</p>`);
}

export async function startBrowserSignIn({
  client,
  openUrl,
  onWrongState,
  port = callbackPort,
  limitMs = callbackLimitMs,
}: BrowserSignInOptions) {
  const redirectUri = `http://${host}:${port}/callback`;
  const { authorizeUrl, state, codeVerifier } = client.startSignIn(redirectUri);
  const { promise: outcome, resolve } = Promise.withResolvers<Outcome>();
  const server = createServer((request, response) => void answer(request, response));
  let limitTimer: NodeJS.Timeout | undefined;
  let hasCallback = false;

  function finish(result: Outcome): void {
    clearTimeout(limitTimer);
    server.close();
    resolve(result);
  }

  async function exchange(query: URLSearchParams): Promise<Outcome> {
    const code = query.get("code");
    if (code === null) {
      const reason = query.get("error") ?? "no code";
      return { ok: false, error: { kind: "refused", reason } };
    }
    try {
      return await client.finishSignIn({ code, codeVerifier, redirectUri });
    } catch (error) {
      return { ok: false, error: { kind: "failed", reason: reasonOf(error) } };
    }
  }

  async function answer({ method, url }: IncomingMessage, response: ServerResponse): Promise<void> {
    const callback = URL.parse(url ?? "", redirectUri);
    if (method !== "GET" || callback?.pathname !== "/callback") {
      sendPage(response, 404, "Not found.");
      return;
    }
    if (callback.searchParams.get("state") !== state) {
      sendPage(response, 400, "This answer does not belong to the sign-in that runs.");
      onWrongState();
      return;
    }
    if (hasCallback) {
      sendPage(response, 400, "The sign-in already has an answer.");
      return;
    }
    hasCallback = true;
    clearTimeout(limitTimer);
    const result = await exchange(callback.searchParams);
    if (result.ok) {
      sendPage(response, 200, "Signed in. Close this window.");
    } else {
      sendPage(response, 400, "The sign-in failed. Read the reason in the Stream Deck app.");
    }
    finish(result);
  }

  async function stop(): Promise<void> {
    const closed = server.listening ? once(server, "close") : undefined;
    finish({ ok: false, error: { kind: "stopped" } });
    server.closeAllConnections();
    await closed;
  }

  server.listen(port, host);
  try {
    await once(server, "listening");
  } catch (error) {
    finish({ ok: false, error: { kind: "port-unavailable", port, reason: reasonOf(error) } });
    return { outcome, stop };
  }
  limitTimer = setTimeout(
    () => finish({ ok: false, error: { kind: "no-callback", limitMs } }),
    limitMs,
  );
  try {
    await openUrl(authorizeUrl);
  } catch (error) {
    finish({ ok: false, error: { kind: "failed", reason: reasonOf(error) } });
  }
  return { outcome, stop };
}
