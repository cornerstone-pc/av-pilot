---
name: build
description: Build the sections of the plan file of one feature of this repo, with one worktree and one green PR per section, and the evidence. Never merges. Use after Brian gives the go on .scratch/<feature>/PLAN.md.
argument-hint: "<feature>"
---

# Build

Each section of the plan gets one worktree, one branch, and one PR. Brian squash-merges. Nobody else merges,
rebases a pushed branch, or pushes with force.

## Before you start

1. Find the main checkout, which is the first line of `git worktree list`. Read `.scratch/<feature>/PLAN.md` there.
   If the file does not exist, or Brian gave no go on it, stop and tell Brian.
2. Run `git fetch origin`, then `gh pr list --state all --head <feature>-pr-<n>` for each section.
   Skip a section that has an open or a merged PR.
3. Take the other sections in order. A section waits until Brian merges each PR that its Depends on line names.

## Each section

1. In the main checkout, run `git worktree add --no-track -b <feature>-pr-<n> ../av-pilot-<feature>-pr-<n> origin/main`.
   Work only in that worktree. Run `bun install` there.
2. Read `AGENTS.md`. Build the Change line test-first, against the localhost fakes in `test/fakes/`.
   If a fake lacks a command that the section needs, add the command to that fake.
3. Run `bun run check` and `bun run build`. Both must pass.
4. Commit with a plain `git commit`. The hook must pass.
5. Do the skill `avp:verify` on the Proof line. If it fails, fix the cause and start again at step 3.
   A second failure for the same reason stops the section. Tell Brian the cause.
6. Open the PR as the next section shows.

## The PR

`avp:fix` uses these steps too.

1. Run `git push -u origin <branch>`.
2. Write the body to a file outside the repo, with these headings in order:
   - `## Why`: the problem, or the root cause of a bug.
   - `## What changed`: what the volunteer or the next developer gets.
   - `## Scope`: what is in, and what is out.
   - `## Tradeoffs`: each rejected choice that a reviewer would ask about.
   - `## Blast Radius`: what breaks in the booth if this is wrong.
   - `## Verification`: each command with its result, then what stays unverified until a church-booth smoke test.
3. Run `gh pr create --base main --head <branch> --title "<type(scope): subject>" --body-file <body file>`.
4. Run `gh pr checks <PR number> --watch`. If the job `check` is red, follow the checks step of `avp:babysit`.

## The end

1. Run `git worktree remove ../av-pilot-<branch>` in the main checkout for each green PR.
2. Give Brian each PR URL, each stopped section with its cause, and each section that waits for a merge.
