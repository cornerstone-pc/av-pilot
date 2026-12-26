import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { once } from "node:events";
import { createServer, type Server } from "node:http";
import { createQueue } from "../../src/config/queue";
import { createSpotifyClients } from "../../src/config/spotify-clients";
import type { SpotifyStatusMessage } from "../../src/config/spotify-messages";
import { createSpotifySignIn } from "../../src/config/spotify-sign-in";
import { createSpotifyTokens } from "../../src/config/spotify-tokens";
import { createSpotifyClient } from "../../src/devices/spotify";
import { boundPort } from "../fakes/ptzoptics-server";
import { startSpotifyServer } from "../fakes/spotify-server";
import { waitUntil } from "../../verify/wait";

const host = "127.0.0.1";
const signInDays = 180;
const signedInAtMs = 1_800_000_000_000;
const spotify = { kind: "spotify", name: "Spotify", clientId: "booth-client" } as const;
const lobby = { kind: "spotify", name: "Lobby", clientId: "lobby-client" } as const;
const signedOut = { name: "Spotify", signIn: null, error: null };
const signedIn = {
  name: "Spotify",
  signIn: {
    startedAtMs: signedInAtMs,
    endsAtMs: signedInAtMs + signInDays * 24 * 60 * 60 * 1000,
  },
  error: null,
};

async function listenOnFreePort(): Promise<{ server: Server; port: number }> {
  const server = createServer().listen(0, host);
  await once(server, "listening");
  return { server, port: boundPort(server.address()) };
}

async function closeServer(server: Server): Promise<void> {
  const closed = once(server, "close");
  server.close();
  await closed;
}

describe("the sign-in with the Spotify fake", () => {
  let fake: Awaited<ReturnType<typeof startSpotifyServer>>;
  let port: number;
  let settings: unknown;
  let openedUrls: string[];
  let statuses: SpotifyStatusMessage[];
  let failures: string[];
  let signIn: ReturnType<typeof createSpotifySignIn>;

  function start(limitMs?: number): void {
    const enqueue = createQueue();
    const tokens = createSpotifyTokens((task) =>
      enqueue(() =>
        task({
          readSettings: async () => settings,
          async writeSettings(next) {
            settings = next;
          },
        }),
      ),
    );
    signIn = createSpotifySignIn({
      clients: createSpotifyClients((profile) =>
        createSpotifyClient({
          clientId: profile.clientId,
          tokenStore: tokens.storeOf(profile),
          accountsUrl: fake.url,
          apiUrl: fake.url,
          now: () => signedInAtMs,
        }),
      ),
      listSignIns: tokens.list,
      async openUrl(url) {
        openedUrls.push(url);
      },
      async sendStatus(status) {
        statuses.push(status);
      },
      reportFailure: ({ kind }) => failures.push(kind),
      port,
      limitMs,
    });
    signIn.setProfiles([spotify, lobby]);
  }

  async function click(device = "Spotify"): Promise<string> {
    await signIn.answer({ event: "signInSpotify", device });
    return openedUrls.at(-1) ?? "";
  }

  function callback(query: Record<string, string>, init?: RequestInit): Promise<Response> {
    const search = new URLSearchParams(query).toString();
    return fetch(`http://${host}:${port}/callback?${search}`, init);
  }

  function lastStatus() {
    return statuses.at(-1)?.devices.find(({ name }) => name === "Spotify");
  }

  async function waitForError(text: string): Promise<void> {
    await waitUntil(`the status shows ${text}`, () => lastStatus()?.error?.includes(text) === true);
  }

  async function expectNoListener(): Promise<void> {
    await waitUntil("the listener stops", async () => {
      try {
        await callback({});
        return false;
      } catch {
        return true;
      }
    });
  }

  beforeEach(async () => {
    fake = await startSpotifyServer();
    const free = await listenOnFreePort();
    await closeServer(free.server);
    ({ port } = free);
    settings = { devices: [spotify, lobby] };
    openedUrls = [];
    statuses = [];
    failures = [];
    start();
  });

  afterEach(async () => {
    signIn.setProfiles([]);
    await fake.stop();
  });

  it("listens only from the click to the approval, then shows the dates", async () => {
    await expectNoListener();
    const authorizeUrl = await click();
    expect(new URL(authorizeUrl).searchParams.get("redirect_uri")).toBe(
      `http://127.0.0.1:${port}/callback`,
    );

    const page = await fetch(authorizeUrl);

    expect(page.status).toBe(200);
    expect(await page.text()).toContain("Signed in. Close this window.");
    await waitUntil("the status shows the sign-in", () => lastStatus()?.signIn !== null);
    expect(lastStatus()).toEqual(signedIn);
    expect(settings).toMatchObject({
      spotifyTokens: { Spotify: { authorizedAtMs: signedInAtMs } },
    });
    expect(failures).toEqual([]);
    await expectNoListener();
  });

  it("sends no token in a status", async () => {
    await fetch(await click());
    await waitUntil("the status shows the sign-in", () => lastStatus()?.signIn !== null);

    expect(JSON.stringify(statuses)).not.toMatch(/token/i);
  });

  it("stores nothing for a wrong state, and still accepts the right one", async () => {
    const authorizeUrl = await click();

    expect((await callback({ code: "code" })).status).toBe(400);
    expect((await callback({ code: "code", state: "wrong" })).status).toBe(400);
    await waitForError("does not belong to this sign-in");
    expect(settings).toEqual({ devices: [spotify, lobby] });
    expect(fake.requests()).toEqual([]);
    expect(failures).toEqual(["wrong-state", "wrong-state"]);

    await fetch(authorizeUrl);
    await waitUntil("the status shows the sign-in", () => lastStatus()?.signIn !== null);
    expect(lastStatus()).toEqual(signedIn);
  });

  it("answers only GET /callback", async () => {
    const state = new URL(await click()).searchParams.get("state") ?? "";

    expect((await callback({ code: "code", state }, { method: "POST" })).status).toBe(404);
    expect((await fetch(`http://${host}:${port}/other?state=${state}`)).status).toBe(404);
    expect(fake.requests()).toEqual([]);
  });

  it("shows an error when the volunteer refuses", async () => {
    fake.setConditions({ isAuthorizationApproved: false });

    const page = await fetch(await click());

    expect(await page.text()).not.toContain("Signed in");
    await waitForError("Spotify did not get your approval");
    expect(settings).toEqual({ devices: [spotify, lobby] });
    await expectNoListener();
  });

  it("shows an error when Spotify refuses the code", async () => {
    const state = new URL(await click()).searchParams.get("state") ?? "";

    expect((await callback({ code: "unknown", state })).status).toBe(400);

    await waitForError("Spotify did not finish the sign-in");
    expect(failures).toEqual(["token-refused"]);
    expect(settings).toEqual({ devices: [spotify, lobby] });
  });

  it("stops the listener at the time limit", async () => {
    start(20);
    await click();

    await waitForError("No approval came in time");
    await expectNoListener();
  });

  it("replaces a running sign-in", async () => {
    const [first, second] = await Promise.all([click(), click("Lobby")]).then(() => openedUrls);
    expect(openedUrls).toHaveLength(2);

    const oldState = new URL(first ?? "").searchParams.get("state") ?? "";
    expect((await callback({ code: "code", state: oldState })).status).toBe(400);
    await fetch(second ?? "");

    await waitUntil(
      "Lobby is signed in",
      () => statuses.at(-1)?.devices.find(({ name }) => name === "Lobby")?.signIn !== null,
    );
    expect(lastStatus()).toEqual(signedOut);
  });

  it("shows an error when another program uses the port", async () => {
    const other = createServer().listen(port, host);
    await once(other, "listening");

    await click();

    await waitForError(`port ${port}`);
    expect(openedUrls).toEqual([]);
    await closeServer(other);
  });

  it("stops the listener when the device is removed", async () => {
    await click();
    signIn.setProfiles([lobby]);
    await expectNoListener();
    expect(failures).toEqual([]);
  });

  it("removes the tokens at a sign-out", async () => {
    await fetch(await click());
    await waitUntil("the status shows the sign-in", () => lastStatus()?.signIn !== null);

    await signIn.answer({ event: "signOutSpotify", device: "Spotify" });

    expect(lastStatus()).toEqual(signedOut);
    expect(settings).toEqual({ devices: [spotify, lobby], spotifyTokens: {} });
  });

  it("answers a panel that opens with the status of each device", async () => {
    await signIn.answer({ event: "readSpotifyStatus" });

    expect(statuses).toEqual([
      { event: "spotifyStatus", devices: [signedOut, { ...signedOut, name: "Lobby" }] },
    ]);
  });
});
