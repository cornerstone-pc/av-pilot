import { createSocket } from "node:dgram";
import { createFaderRamps } from "./fader-ramps";
import { decodeOscMessage, encodeOscMessage, type OscMessage } from "./osc";

type X32ClientOptions = {
  host: string;
  port: number;
  queryTimeoutMs?: number;
  renewIntervalMs?: number;
};

export type SendFailure = {
  ok: false;
  error:
    { kind: "invalid-message" } | { kind: "send-failed"; message: string } | { kind: "closed" };
};

export type SendResult = { ok: true } | SendFailure;

export type QueryResult =
  { ok: true; args: OscMessage["args"] } | SendFailure | { ok: false; error: { kind: "timeout" } };

type PendingQuery = { address: string; resolve: (result: QueryResult) => void };

type Subscription = { listener: (message: OscMessage) => void };

const closedFailure: SendFailure = { ok: false, error: { kind: "closed" } };

function sendFailed({ message }: Error): SendFailure {
  return { ok: false, error: { kind: "send-failed", message } };
}

export function createX32Client({
  host,
  port,
  queryTimeoutMs = 1000,
  renewIntervalMs = 8000,
}: X32ClientOptions) {
  const socket = createSocket("udp4");
  const socketClosed = new Promise<void>((resolve) => {
    socket.once("close", () => resolve());
  });
  const pendingSends = new Set<(result: SendResult) => void>();
  const pendingQueries = new Set<PendingQuery>();
  const subscriptions = new Set<Subscription>();
  const faderRamps = createFaderRamps({ query, send });
  let renewal: NodeJS.Timeout | undefined;
  let isClosed = false;

  function failPendingSends(failure: SendFailure): void {
    for (const resolve of pendingSends) {
      resolve(failure);
    }
    pendingSends.clear();
  }

  async function send(message: OscMessage): Promise<SendResult> {
    if (isClosed) {
      return closedFailure;
    }
    const encoded = encodeOscMessage(message);
    if (!encoded.ok) {
      return encoded;
    }
    const { promise, resolve } = Promise.withResolvers<SendResult>();
    pendingSends.add(resolve);
    socket.send(encoded.packet, port, host, (error) => {
      pendingSends.delete(resolve);
      resolve(error ? sendFailed(error) : { ok: true });
    });
    return await promise;
  }

  async function query(address: string): Promise<QueryResult> {
    const { promise, resolve } = Promise.withResolvers<QueryResult>();
    const pending = { address, resolve };
    pendingQueries.add(pending);
    const timer = setTimeout(
      () => resolve({ ok: false, error: { kind: "timeout" } }),
      queryTimeoutMs,
    );
    void send({ address, args: [] }).then((sent) => {
      if (!sent.ok) {
        resolve(sent);
      }
    });
    const result = await promise;
    clearTimeout(timer);
    pendingQueries.delete(pending);
    return result;
  }

  function requestChanges(): void {
    void send({ address: "/xremote", args: [] });
  }

  function subscribe(listener: (message: OscMessage) => void): () => void {
    if (isClosed) {
      return () => {};
    }
    const subscription = { listener };
    subscriptions.add(subscription);
    if (renewal === undefined) {
      requestChanges();
      renewal = setInterval(requestChanges, renewIntervalMs);
    }
    return () => {
      subscriptions.delete(subscription);
      if (subscriptions.size === 0) {
        stopRenewal();
      }
    };
  }

  function stopRenewal(): void {
    clearInterval(renewal);
    renewal = undefined;
  }

  async function close(): Promise<void> {
    if (!isClosed) {
      isClosed = true;
      stopRenewal();
      subscriptions.clear();
      faderRamps.stopAll(closedFailure);
      failPendingSends(closedFailure);
      for (const { resolve } of pendingQueries) {
        resolve(closedFailure);
      }
      socket.close();
    }
    await socketClosed;
  }

  socket.on("error", (error) => failPendingSends(sendFailed(error)));

  socket.on("message", (packet) => {
    const decoded = decodeOscMessage(packet);
    if (!decoded.ok) {
      return;
    }
    const { address, args } = decoded.message;
    for (const pending of pendingQueries) {
      if (pending.address === address) {
        pending.resolve({ ok: true, args });
      }
    }
    for (const { listener } of subscriptions) {
      listener(decoded.message);
    }
  });

  const { rampFader, cancelFaderRamp } = faderRamps;
  return { send, query, subscribe, rampFader, cancelFaderRamp, close };
}
