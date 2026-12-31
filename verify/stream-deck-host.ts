import { writeFile } from "node:fs/promises";
import type { ServerWebSocket } from "bun";
import { z } from "zod";
import { loopbackHost } from "./device-host";
import { actionId, manifest, type ActionName } from "./plugin-folder";

const incomingSchema = z.discriminatedUnion("event", [
  z.object({ event: z.literal("registerPlugin"), uuid: z.string() }),
  z.object({ event: z.literal("registerPropertyInspector"), uuid: z.string() }),
  z.object({ event: z.literal("getGlobalSettings"), id: z.string().optional() }),
  z.object({ event: z.literal("setGlobalSettings"), payload: z.json() }),
  z.object({ event: z.literal("setSettings"), payload: z.json() }),
  z.object({ event: z.literal("sendToPlugin"), payload: z.json() }),
  z.object({ event: z.literal("sendToPropertyInspector"), payload: z.json() }),
  z.object({
    event: z.literal("setState"),
    context: z.string(),
    payload: z.object({ state: z.int() }),
  }),
  z.object({
    event: z.literal("setTitle"),
    context: z.string(),
    payload: z.object({ title: z.string().optional() }),
  }),
  z.object({ event: z.literal("openUrl"), payload: z.object({ url: z.url() }) }),
  z.object({ event: z.literal("showAlert"), context: z.string() }),
  z.object({ event: z.literal("showOk"), context: z.string() }),
]);

type IncomingMessage = z.infer<typeof incomingSchema>;
type Json = z.infer<ReturnType<typeof z.json>>;
type Client = "plugin" | "panel";
type Socket = ServerWebSocket<undefined>;

type LogEntry =
  | { atMs: number; from: Client; to: "host"; message: IncomingMessage; raw: unknown }
  | { atMs: number; from: "host"; to: Client; raw: object };

type DeckKey = {
  name: ActionName;
  address: { action: string; context: string; device: string };
  settings: Json;
  state: number;
};

const deckId = "deck-1";

const applicationInfo = JSON.stringify({
  application: {
    font: "sans-serif",
    language: "en",
    platform: "mac",
    platformVersion: "26",
    version: "7.1.0.1",
  },
  colors: {},
  devicePixelRatio: 2,
  devices: [{ id: deckId, name: "Deck", size: { columns: 5, rows: 3 }, type: 0 }],
  plugin: { uuid: manifest.UUID, version: manifest.Version },
});

function createKey(name: ActionName, context: string): DeckKey {
  return {
    name,
    address: { action: actionId(name), context, device: deckId },
    settings: {},
    state: 0,
  };
}

export type StreamDeckHost = ReturnType<typeof startStreamDeckHost>;

export function startStreamDeckHost(
  firstAction: ActionName,
  { isInMultiAction = false }: { isInMultiAction?: boolean } = {},
) {
  let key = createKey(firstAction, "key-1");
  let keys = [key];
  const placement = isInMultiAction
    ? { isInMultiAction }
    : { isInMultiAction, coordinates: { column: 0, row: 0 } };
  const gesture = isInMultiAction ? { userDesiredState: 0 } : {};
  const log: LogEntry[] = [];
  const clients = new Map<Client, Socket>();
  let globalSettings: Json = {};
  let problem: string | undefined;

  function send(to: Client, message: object): void {
    const socket = clients.get(to);
    if (socket !== undefined) {
      log.push({ atMs: performance.now(), from: "host", to, raw: message });
      socket.send(JSON.stringify(message));
    }
  }

  function sendKeyEvent(event: string, details: object = {}): void {
    send("plugin", {
      event,
      ...key.address,
      payload: {
        settings: key.settings,
        controller: "Keypad",
        ...placement,
        state: key.state,
        resources: {},
        ...details,
      },
    });
  }

  function addKey(name: ActionName): void {
    key = createKey(name, `key-${name}`);
    keys.push(key);
    sendKeyEvent("willAppear");
  }

  function holdKey(): void {
    sendKeyEvent("keyDown", gesture);
  }

  function releaseKey(): void {
    sendKeyEvent("keyUp", gesture);
  }

  function clientOf(socket: Socket): Client {
    return clients.get("panel") === socket ? "panel" : "plugin";
  }

  function answer(from: Client, message: IncomingMessage): void {
    switch (message.event) {
      case "registerPlugin":
        return;
      case "registerPropertyInspector":
        send("plugin", { event: "propertyInspectorDidAppear", ...key.address });
        return;
      case "getGlobalSettings":
        send(from, {
          event: "didReceiveGlobalSettings",
          id: message.id,
          payload: { settings: globalSettings },
        });
        return;
      case "setGlobalSettings":
        globalSettings = message.payload;
        send(from === "plugin" ? "panel" : "plugin", {
          event: "didReceiveGlobalSettings",
          payload: { settings: globalSettings },
        });
        return;
      case "setSettings":
        key.settings = message.payload;
        sendKeyEvent("didReceiveSettings");
        return;
      case "sendToPlugin":
        send("plugin", { ...message, action: key.address.action, context: key.address.context });
        return;
      case "sendToPropertyInspector":
        send("panel", { ...message, action: key.address.action, context: key.address.context });
        return;
      case "setState":
        for (const shownKey of keys) {
          if (shownKey.address.context === message.context) {
            shownKey.state = message.payload.state;
          }
        }
        return;
      case "openUrl":
      case "setTitle":
      case "showAlert":
      case "showOk":
        return;
    }
  }

  const server = Bun.serve({
    hostname: loopbackHost,
    port: 0,
    fetch: (request, bunServer) =>
      bunServer.upgrade(request) ? undefined : new Response("WebSocket only", { status: 426 }),
    websocket: {
      message(socket: Socket, data) {
        const raw: unknown = JSON.parse(String(data));
        const parsed = incomingSchema.safeParse(raw);
        if (!parsed.success) {
          problem = `The stand-in host does not know the message ${String(data)}`;
          return;
        }
        const { data: message } = parsed;
        if (message.event === "registerPlugin") {
          clients.set("plugin", socket);
        }
        if (message.event === "registerPropertyInspector") {
          clients.set("panel", socket);
        }
        const from = clientOf(socket);
        log.push({ atMs: performance.now(), from, to: "host", message, raw });
        answer(from, message);
      },
      close(socket: Socket) {
        const client = clientOf(socket);
        clients.delete(client);
        if (client === "panel") {
          send("plugin", { event: "propertyInspectorDidDisappear", ...key.address });
        }
      },
    },
  });

  const { port } = server;

  return {
    port,
    pluginArguments: [
      "-port",
      String(port),
      "-pluginUUID",
      manifest.UUID,
      "-registerEvent",
      "registerPlugin",
      "-info",
      applicationInfo,
    ],
    panelArguments: (): string[] => [
      String(port),
      "panel-1",
      "registerPropertyInspector",
      applicationInfo,
      JSON.stringify({
        ...key.address,
        payload: { settings: key.settings, ...placement },
      }),
    ],
    isConnected: (client: Client): boolean => clients.has(client),
    globalSettings: (): Json => globalSettings,
    problem: (): string | undefined => problem,
    mark: (): number => log.length,
    receivedSince: (mark: number): IncomingMessage[] =>
      log.slice(mark).flatMap((entry) => (entry.to === "host" ? [entry.message] : [])),
    atMsSince: (mark: number, event: IncomingMessage["event"]): number | undefined =>
      log.slice(mark).find((entry) => entry.to === "host" && entry.message.event === event)?.atMs,
    action: (): ActionName => key.name,
    placeKey: (): void => sendKeyEvent("willAppear"),
    replaceKey(nextAction: ActionName): void {
      sendKeyEvent("willDisappear");
      keys = keys.filter((shownKey) => shownKey !== key);
      addKey(nextAction);
    },
    addKey,
    chooseKey(name: ActionName): void {
      const chosen = keys.find((shownKey) => shownKey.name === name);
      if (chosen === undefined) {
        throw new Error(`The deck has no key ${name}`);
      }
      key = chosen;
    },
    holdKey,
    releaseKey,
    pressKey(): void {
      holdKey();
      releaseKey();
    },
    async stop(logFile: string): Promise<void> {
      await server.stop(true);
      const lines = log.map(({ atMs, from, to, raw }) => JSON.stringify({ atMs, from, to, raw }));
      await writeFile(logFile, `${lines.join("\n")}\n`);
    },
  };
}
