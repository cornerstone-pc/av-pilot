import { z } from "zod";

type SpotifyHosts = { accountsUrl?: string; apiUrl?: string };

const loopbackUrl = z.string().regex(/^http:\/\/127\.0\.0\.1(:\d{1,5})?$/);

export function readSpotifyHosts(
  env: Record<string, string | undefined>,
  reportRejected: (variable: string) => void,
): SpotifyHosts {
  function readUrl(variable: string): string | undefined {
    const value = env[variable];
    if (value === undefined) {
      return undefined;
    }
    const url = loopbackUrl.safeParse(value);
    if (!url.success) {
      reportRejected(variable);
    }
    return url.data;
  }

  return {
    accountsUrl: readUrl("AV_PILOT_SPOTIFY_ACCOUNTS_URL"),
    apiUrl: readUrl("AV_PILOT_SPOTIFY_API_URL"),
  };
}
