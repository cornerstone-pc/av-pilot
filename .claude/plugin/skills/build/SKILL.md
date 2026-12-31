---
name: build
description: Build the sections of the plan file of one feature of this repo, with one worktree and one green PR per section, and the evidence. Never merges. Use after Brian gives the go on .scratch/<feature>/PLAN.md.
argument-hint: "<feature>"
---

# Build

Each section of the plan gets one worktree, one branch, and one PR. Brian squash-merges. Nobody else merges,
rebases a pushed branch, or pushes with force.

## Before you start

1. Find the main checkout, which is the first line of `git worktree list`. Run `git fetch origin` and fast-forward main there.
   Read this file and each `avp` `SKILL.md` of the run from disk there, because the loaded copy can be old.
   Read `.scratch/<feature>/PLAN.md` there.
   If the file does not exist, or Brian gave no go on it, stop and tell Brian.
2. Run `gh pr list --state all --head <feature>-<slug>` for each section.
   Skip a section that has an open or a merged PR.
3. A section is ready when its Depends on line is none, or Brian merged each PR that the line names.
   Ready sections can run at the same time, each in its own worktree. Each other section waits.

## Each section

1. In the main checkout, run `git worktree add --no-track -b <feature>-<slug> ../av-pilot-<feature>-<slug> origin/main`.
   Work only in that worktree. Run `bun install` there.
2. Read `AGENTS.md`. Build the Change line test-first, against the localhost fakes in `test/fakes/`.
   If a fake lacks a command that the section needs, add the command to that fake.
   A settings panel sends a request only after a user action, a status message, or the open of the panel.
   A reply of the plugin never causes a request. The report of the builder says how it checked this.
3. Run `bun run check` and `bun run build`. Both must pass.
4. Commit with a plain `git commit`. The hook must pass.
   A builder subagent stops before the commit. The orchestrator reviews the diff and makes the commit.
5. Do the skill `avp:verify` on the Proof line. If it fails, fix the cause and start again at step 3.
   A second failure for the same reason stops the section. Tell Brian the cause.
   A run refuses an evidence folder that is not empty. Give a review run after a subagent the folder `evidence/review/<feature>`.
6. This step applies when the section adds or changes a Stream Deck action and the skill `verify-av-pilot` exists.
   If its feature map differs from the code, run the pstack skill `maintain-verification-skill`.
   Commit its corrections to this branch.
7. Open the PR as the next section shows.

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
4. Wait about 25 seconds, because GitHub reports no checks before that. Then run `gh pr checks <PR number> --watch`.
   If the job `check` is red, follow the checks step of `avp:babysit`.

## The repeated mistake

`avp:fix` and `avp:babysit` use these steps too. A mistake repeats when one of these happens in one run:

- a second failed verify for one cause
- a second red check for one cause
- a review comment that repeats an earlier one

1. Run the pstack skill `correct` on the mistake.
2. Land the result as a type, a lint rule, or a test, in a separate `avp:fix` PR. Prose is not a result.

## The pstack skills

The `Skill` tool refuses these skills. Read `skills/<name>/SKILL.md` in the install path of pstack, and follow it.
`~/.claude/plugins/installed_plugins.json` gives that path.
If pstack is not installed, tell Brian which skill did not run and why. Never skip the step silently.

## The end

1. If a mistake repeated, do the steps of "The repeated mistake".
2. After the last section of the plan, run the pstack skill `reflect`. Give Brian its proposals.
   Change no skill before Brian approves.
3. Run `git worktree remove ../av-pilot-<branch>` in the main checkout for each green PR.
4. Give Brian each PR URL, each stopped section with its cause, and each section that waits for a merge.
