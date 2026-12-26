import { z } from "zod";

export type RequestError =
  | { kind: "rate-limit"; retryAfterSeconds: number | undefined }
  | { kind: "network"; reason: string }
  | { kind: "timeout"; timeoutMs: number };

export type HttpReply =
  { ok: true; status: number; body: unknown } | { ok: false; error: RequestError };

const codeSchema = z.object({ code: z.string() });
const networkErrorSchema = z.union([
  z.object({ cause: codeSchema }).transform(({ cause }) => cause.code),
  codeSchema.transform(({ code }) => code),
]);

function parseBody(body: string): unknown {
  if (body === "") {
    return undefined;
  }
  try {
    return JSON.parse(body);
  } catch {
    return body;
  }
}

function parseRetryAfter(response: Response): number | undefined {
  const seconds = Number.parseInt(response.headers.get("retry-after") ?? "", 10);
  return Number.isNaN(seconds) ? undefined : seconds;
}

export async function sendRequest(
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<HttpReply> {
  const signal = AbortSignal.timeout(timeoutMs);
  try {
    const response = await fetch(url, { ...init, signal });
    const body = parseBody(await response.text());
    return response.status === 429
      ? {
          ok: false,
          error: { kind: "rate-limit", retryAfterSeconds: parseRetryAfter(response) },
        }
      : { ok: true, status: response.status, body };
  } catch (error) {
    if (signal.aborted) {
      return { ok: false, error: { kind: "timeout", timeoutMs } };
    }
    const reason = networkErrorSchema.safeParse(error).data ?? "unknown";
    return { ok: false, error: { kind: "network", reason } };
  }
}
