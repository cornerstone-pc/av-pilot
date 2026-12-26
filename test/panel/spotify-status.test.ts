import { describe, expect, it } from "bun:test";
import { describeSignIn } from "../../src/panel/spotify-status";

const dayMs = 24 * 60 * 60 * 1000;
const startedAtMs = Date.UTC(2026, 0, 15, 12);
const endsAtMs = startedAtMs + 180 * dayMs;
const signedIn = { name: "Spotify", signIn: { startedAtMs, endsAtMs }, error: null };
const startDate = new Date(startedAtMs).toLocaleDateString();
const endDate = new Date(endsAtMs).toLocaleDateString();
const text = `Signed in on ${startDate}. The sign-in ends on ${endDate}.`;

describe("describeSignIn", () => {
  it.each([
    [null, undefined],
    ["The port is in use.", "The port is in use."],
  ])("describes a device that is not signed in, with the error %p", (error, problem) => {
    expect(describeSignIn({ name: "Spotify", signIn: null, error }, startedAtMs)).toEqual({
      text: "Not signed in",
      problem,
    });
  });

  it.each([
    ["180 days", 180 * dayMs, undefined],
    ["14 days and 1 ms", 14 * dayMs + 1, undefined],
    ["14 days", 14 * dayMs, "The sign-in ends soon. Choose Sign out, then Sign in."],
    ["1 ms", 1, "The sign-in ends soon. Choose Sign out, then Sign in."],
    ["no time", 0, "The sign-in ended. Choose Sign out, then Sign in."],
  ])("shows both dates with %s left", (_case, leftMs, problem) => {
    expect(describeSignIn(signedIn, endsAtMs - leftMs)).toEqual({ text, problem });
  });
});
