import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { sendRequest, type RequestError } from "./http";

export type SpotifyTokens = {
  accessToken: string;
  refreshToken: string;
  expiresAtMs: number;
  authorizedAtMs: number;
};

export type SpotifyTokenStore = {
  read(): Promise<SpotifyTokens | undefined>;
  write(tokens: SpotifyTokens | undefined): Promise<void>;
};

type SignInOptions = {
  clientId: string;
  tokenStore: SpotifyTokenStore;
  accountsUrl: string;
  timeoutMs: number;
  now: () => number;
};

type CodeExchange = { code: string; codeVerifier: string; redirectUri: string };

type GrantError =
  | RequestError
  | { kind: "token-refused"; reason: string }
  | { kind: "unexpected-reply"; status: number };

export type AccessError = GrantError | { kind: "not-signed-in" } | { kind: "sign-in-ended" };

type Grant = { accessToken: string; refreshToken: string | undefined; expiresAtMs: number };

type GrantResult = { ok: true; grant: Grant } | { ok: false; error: GrantError };

export type SignInResult = { ok: true } | { ok: false; error: GrantError };

type AccessResult = { ok: true; accessToken: string } | { ok: false; error: AccessError };

const scope = "user-modify-playback-state user-read-playback-state playlist-read-private";
const refreshMarginMs = 60_000;
const notSignedIn: AccessResult = { ok: false, error: { kind: "not-signed-in" } };

const grantSchema = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1).optional(),
  expires_in: z.number().positive(),
});

const refusalSchema = z.object({ error: z.string() });

export function createSignIn({ clientId, tokenStore, accountsUrl, timeoutMs, now }: SignInOptions) {
  let pendingRefresh: Promise<AccessResult> | undefined;

  function startSignIn(redirectUri: string) {
    const codeVerifier = randomBytes(64).toString("base64url");
    const state = randomBytes(16).toString("base64url");
    const query = new URLSearchParams({
      client_id: clientId,
      response_type: "code",
      redirect_uri: redirectUri,
      code_challenge_method: "S256",
      code_challenge: createHash("sha256").update(codeVerifier).digest("base64url"),
      state,
      scope,
    });
    return { authorizeUrl: `${accountsUrl}/authorize?${query.toString()}`, state, codeVerifier };
  }

  async function requestGrant(form: Record<string, string>): Promise<GrantResult> {
    const requestedAtMs = now();
    const reply = await sendRequest(
      `${accountsUrl}/api/token`,
      { method: "POST", body: new URLSearchParams({ ...form, client_id: clientId }) },
      timeoutMs,
    );
    if (!reply.ok) {
      return reply;
    }
    const { status, body } = reply;
    const grant = grantSchema.safeParse(body);
    if (status === 200 && grant.success) {
      const { access_token, refresh_token, expires_in } = grant.data;
      return {
        ok: true,
        grant: {
          accessToken: access_token,
          refreshToken: refresh_token,
          expiresAtMs: requestedAtMs + expires_in * 1000,
        },
      };
    }
    const refusal = refusalSchema.safeParse(body);
    return refusal.success
      ? { ok: false, error: { kind: "token-refused", reason: refusal.data.error } }
      : { ok: false, error: { kind: "unexpected-reply", status } };
  }

  async function finishSignIn({
    code,
    codeVerifier,
    redirectUri,
  }: CodeExchange): Promise<SignInResult> {
    const authorizedAtMs = now();
    const result = await requestGrant({
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri,
      code_verifier: codeVerifier,
    });
    if (!result.ok) {
      return result;
    }
    const { refreshToken, ...access } = result.grant;
    if (refreshToken === undefined) {
      return { ok: false, error: { kind: "unexpected-reply", status: 200 } };
    }
    await tokenStore.write({ ...access, refreshToken, authorizedAtMs });
    return { ok: true };
  }

  async function signOut(): Promise<void> {
    await tokenStore.write(undefined);
  }

  async function refreshAccess(): Promise<AccessResult> {
    const tokens = await tokenStore.read();
    if (tokens === undefined) {
      return notSignedIn;
    }
    const result = await requestGrant({
      grant_type: "refresh_token",
      refresh_token: tokens.refreshToken,
    });
    const stored = await tokenStore.read();
    if (stored?.refreshToken !== tokens.refreshToken) {
      return stored === undefined ? notSignedIn : { ok: true, accessToken: stored.accessToken };
    }
    if (result.ok) {
      const { accessToken, refreshToken = tokens.refreshToken, expiresAtMs } = result.grant;
      await tokenStore.write({ ...tokens, accessToken, refreshToken, expiresAtMs });
      return { ok: true, accessToken };
    }
    if (result.error.kind === "token-refused" && result.error.reason === "invalid_grant") {
      await tokenStore.write(undefined);
      return { ok: false, error: { kind: "sign-in-ended" } };
    }
    return result;
  }

  async function shareRefresh(): Promise<AccessResult> {
    pendingRefresh ??= refreshAccess().finally(() => {
      pendingRefresh = undefined;
    });
    return await pendingRefresh;
  }

  async function readAccess(): Promise<AccessResult> {
    const tokens = await tokenStore.read();
    if (tokens === undefined) {
      return notSignedIn;
    }
    return tokens.expiresAtMs - now() > refreshMarginMs
      ? { ok: true, accessToken: tokens.accessToken }
      : await shareRefresh();
  }

  async function replaceAccess(refusedAccessToken: string): Promise<AccessResult> {
    const tokens = await tokenStore.read();
    return tokens === undefined || tokens.accessToken === refusedAccessToken
      ? await shareRefresh()
      : { ok: true, accessToken: tokens.accessToken };
  }

  return { startSignIn, finishSignIn, signOut, readAccess, replaceAccess };
}
