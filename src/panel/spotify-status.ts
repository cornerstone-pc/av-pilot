import type { SpotifyStatus } from "../config/spotify-messages";

const warningMs = 14 * 24 * 60 * 60 * 1000;

function warningOf(leftMs: number): string | undefined {
  if (leftMs > warningMs) {
    return undefined;
  }
  const state = leftMs > 0 ? "ends soon" : "ended";
  return `The sign-in ${state}. Choose Sign out, then Sign in.`;
}

export function describeSignIn(
  { signIn, error }: SpotifyStatus,
  nowMs: number,
): { text: string; problem: string | undefined } {
  if (signIn === null) {
    return { text: "Not signed in", problem: error ?? undefined };
  }
  const startDate = new Date(signIn.startedAtMs).toLocaleDateString();
  const endDate = new Date(signIn.endsAtMs).toLocaleDateString();
  return {
    text: `Signed in on ${startDate}. The sign-in ends on ${endDate}.`,
    problem: warningOf(signIn.endsAtMs - nowMs),
  };
}
