---
name: verify
description: Prove that a change of this repo works in the real built plugin against the localhost device fakes, save the evidence, and record what stays unverified until a church-booth smoke test. Use before the PR of a build or a fix, or when Brian asks to see a feature work.
argument-hint: "[<what to prove>]"
---

# Verify

Drive only the localhost fakes in `test/fakes/`. Never point a run at a real camera or the real X32.

## The evidence folder

Use `.scratch/<branch>/evidence/` in the main checkout, which is the first line of `git worktree list`.
The removal of a worktree deletes the `.scratch/` inside it. The folder is gitignored, so quote the lines that matter in the PR body.

## The run

The skill `verify-av-pilot` drives the compiled plugin and its Property Inspector as a volunteer does.
It does not exist yet. PR #2 of the roadmap creates it with the pstack skill `create-verification-skill`.

**When `verify-av-pilot` exists:** follow it for each feature that the diff changes. Save its evidence in the folder.

**Until then:**

1. Run `bun run check`, then `bun run build`, in the worktree of the change.
2. Run `bun test <file>` for each test file that covers the change against a fake.
   Check that the test asserts the packet that reached the fake, or the state of the fake after it.
3. Save the command, the full output, and the exit code of each run in the evidence folder.
4. Report that no run drove the compiled plugin or the Property Inspector. A green test does not prove either one.

A failed run is a failed proof. Never weaken a test or a journey to make it pass.

## The report

Give each command with its result, and the path of the evidence folder. Then give the list "Unverified until a church-booth smoke test".
It names each behavior of the change that only the real camera firmware, the real X32, or the booth network can prove.
Write `none` only when the change touches no device and no network. The list goes in the PR body under `## Verification`.
