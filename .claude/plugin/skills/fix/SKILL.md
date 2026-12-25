---
name: fix
description: Fix a bug or make a small change of this repo with no plan, with one green PR that shows the red and green proof. Never merges. Use when Brian describes a bug or a small change.
argument-hint: "<description>"
---

# Fix

One worktree, one branch, and one PR. Brian merges. A change that needs more than one PR goes to `avp:plan`.
Stop and tell Brian when you see that.

## Steps

1. Write one done condition of one sentence. Choose a slug of two to four lowercase words with hyphens.
2. In the main checkout, which is the first line of `git worktree list`, run `git fetch origin`.
   Then run `git worktree add --no-track -b fix-<slug> ../av-pilot-fix-<slug> origin/main`.
   Work only in that worktree. Run `bun install` there.
3. Read `AGENTS.md`. Write one test that shows the bug, or the behavior that the change adds.
   A device bug gets a test against its localhost fake in `test/fakes/`.
4. Run `bun test <file>` before the fix. It must fail on the done condition, not on an import error.
   Save the command and its output. Do not commit yet, because the hook blocks a red test.
5. Fix the root cause. Run the same command. It must pass. Save its output.
6. Run `bun run check` and `bun run build`. Both must pass.
7. Commit the test and the fix together, with a plain `git commit`. The hook must pass.
8. Do the skill `avp:verify` on the done condition.
9. Open the PR with the steps of "The PR" in [`../build/SKILL.md`](../build/SKILL.md).
   Put the root cause under `## Why`. Quote the red output and the green output under `## Verification`.

If no test goes red on the bug, stop. Tell Brian what you tried. A bug that only the real hardware shows needs a booth check first.

## The end

1. If a mistake repeated, do the steps of "The repeated mistake" in [`../build/SKILL.md`](../build/SKILL.md).
2. Run `git worktree remove ../av-pilot-fix-<slug>` in the main checkout when the PR is green.
3. Give Brian the PR URL, the root cause, and the state of the checks.
