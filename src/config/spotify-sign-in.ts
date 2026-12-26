import { startBrowserSignIn, type BrowserSignInError } from "../devices/spotify";
import { createQueue } from "./queue";
import type { SpotifyClient, SpotifyClients, SpotifyProfile } from "./spotify-clients";
import type { SpotifyRequest, SpotifyStatusMessage } from "./spotify-messages";
import type { StoredSignIn } from "./spotify-tokens";

type SignInError = BrowserSignInError | { kind: "wrong-state" };

type SpotifySignInOptions = {
  clients: SpotifyClients;
  listSignIns: () => Promise<StoredSignIn[]>;
  openUrl: (url: string) => Promise<void>;
  sendStatus: (status: SpotifyStatusMessage) => Promise<void>;
  reportFailure: (error: SignInError) => void;
  port?: number;
  limitMs?: number;
};

type RunningSignIn = {
  device: string;
  client: SpotifyClient;
  stop: () => Promise<void>;
};

const signInDurationMs = 180 * 24 * 60 * 60 * 1000;

function describeError(error: SignInError): string {
  switch (error.kind) {
    case "wrong-state":
      return "An answer came that does not belong to this sign-in. Choose Sign in again.";
    case "refused":
      return "Spotify did not get your approval. Choose Sign in again.";
    case "no-callback":
      return "No approval came in time. Choose Sign in again.";
    case "port-unavailable":
      return `The sign-in cannot use port ${error.port} of this computer. Close the program that uses it.`;
    case "network":
    case "timeout":
      return "The plugin cannot reach Spotify. Check the internet connection.";
    case "stopped":
    case "failed":
    case "rate-limit":
    case "token-refused":
    case "unexpected-reply":
      return "Spotify did not finish the sign-in. Check the client id, then choose Sign in again.";
  }
}

export function createSpotifySignIn({
  clients,
  listSignIns,
  openUrl,
  sendStatus,
  reportFailure,
  port,
  limitMs,
}: SpotifySignInOptions) {
  const enqueueStart = createQueue();
  const errors = new WeakMap<SpotifyClient, string>();
  let running: RunningSignIn | undefined;

  function errorOf(device: string): string | null {
    const client = clients.get(device);
    return client === undefined ? null : (errors.get(client) ?? null);
  }

  async function publishStatus(): Promise<void> {
    const signIns = await listSignIns();
    await sendStatus({
      event: "spotifyStatus",
      devices: signIns.map(({ name, tokens }) => ({
        name,
        signIn:
          tokens === undefined
            ? null
            : {
                startedAtMs: tokens.authorizedAtMs,
                endsAtMs: tokens.authorizedAtMs + signInDurationMs,
              },
        error: errorOf(name),
      })),
    });
  }

  function publishInBackground(): void {
    publishStatus().catch((error: unknown) =>
      reportFailure({ kind: "failed", reason: String(error) }),
    );
  }

  function fail(client: SpotifyClient, error: SignInError): void {
    errors.set(client, describeError(error));
    reportFailure(error);
  }

  async function start(device: string): Promise<void> {
    await running?.stop();
    const client = clients.get(device);
    if (client === undefined) {
      return;
    }
    errors.delete(client);
    const { outcome, stop } = await startBrowserSignIn({
      client,
      openUrl,
      onWrongState() {
        fail(client, { kind: "wrong-state" });
        publishInBackground();
      },
      port,
      limitMs,
    });
    running = { device, client, stop };
    void outcome.then((result) => {
      if (result.ok) {
        errors.delete(client);
      } else if (result.error.kind !== "stopped") {
        fail(client, result.error);
      }
      publishInBackground();
    });
  }

  return {
    publishStatus,
    setProfiles(profiles: SpotifyProfile[]): void {
      clients.setProfiles(profiles);
      if (running !== undefined && clients.get(running.device) !== running.client) {
        void running.stop();
        running = undefined;
      }
    },
    async answer(request: SpotifyRequest): Promise<void> {
      switch (request.event) {
        case "readSpotifyStatus":
          break;
        case "signInSpotify":
          await enqueueStart(() => start(request.device));
          break;
        case "signOutSpotify":
          await clients.get(request.device)?.signOut();
          break;
      }
      await publishStatus();
    },
  };
}
