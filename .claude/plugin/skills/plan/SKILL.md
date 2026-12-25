---
name: plan
description: Write the plan file of one feature of this repo, .scratch/<feature>/PLAN.md, with one section per PR, and stop for one go from Brian. Use when Brian gives an outcome statement for a new feature.
argument-hint: "<outcome statement>"
---

# Plan

The plan file is gitignored. Write it in the main checkout, which is the first line of `git worktree list`.
Never commit it. A bug or a small change goes to `avp:fix`, not to a plan.

## Steps

1. Run `git fetch origin`. Read `AGENTS.md` and the code that the feature touches, as it is on `origin/main`.
2. Check that the outcome statement says what the booth volunteer can do, and why. If one part is missing, ask Brian for it.
3. Choose a feature slug of two to four lowercase words with hyphens. Check that `.scratch/<feature>/` does not exist.
4. Settle each open question with a run against the localhost fakes in `test/fakes/`, or with the documents of the device.
   Ask Brian only a product call that no run can settle.
5. Write `.scratch/<feature>/PLAN.md` in the shape below. One PR is one small vertical slice with its own evidence.
   Give a shared panel part, or a change to the verify harness itself, its own section, apart from a Stream Deck action.
   The journeys and the feature file of an action stay with the action.

## The shape

Open the file with the outcome and a list of the PRs in the order they land. Then write one section per PR.
The slug of a section is one to three lowercase words with hyphens, for example `x32-client`. It is not a number.

```markdown
## <slug>: <type(scope): subject>

- Depends on: none, or the slugs that this code builds on
- Change: what the volunteer can do after the merge
- Out of scope: what a reader can expect here but does not get
- Proof: each user action, and the exact packet, device state, or key state that shows it works
- Booth: what only the real cameras or the real X32 can prove, or none
```

## The go

Stop here. Give Brian the plan path, the PR list, the open product calls, and each Booth line. Ask for one go.

- **A go.** Tell Brian that `/avp:build <feature>` is next.
- **A change.** Change the plan file. Show the plan again and wait.
