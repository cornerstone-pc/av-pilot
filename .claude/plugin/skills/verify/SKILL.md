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

1. Run `bun run check`, then `bun run build`, in the worktree of the change. Save each output in the evidence folder.
2. Follow the skill `verify-av-pilot` for each feature that the diff changes. It drives the compiled plugin and its settings panel.
   Give it `--evidence <evidence folder>/<feature>`.

A failed run is a failed proof. Never weaken a test or a journey to make it pass.

## The live Stream Deck app

The app of Brian loads the plugin through a symlink to the `.sdPlugin` folder of the main checkout.
A panel and a plugin process from two builds can send requests to the real Spotify account without end.

1. Ask Brian for a go before each copy of a build to that folder.
2. Copy with `rsync -a`, and never with `--delete`, which removes the plugin logs.
3. Ask Brian to quit the app and start it again. `bunx streamdeck restart` can print `Restarted` and leave the old process.
4. Run `ps -axo pid,lstart,command | grep bin/plugin.js`. The start time must be after the copy.
5. Only then tell Brian to open a panel. Read the plugin log after his check.

## The report

Give each command with its result, and the path of the evidence folder. Then give the two `Unverified` lists that the run prints.
Add each behavior of the change that only the Stream Deck app, the real camera firmware, the real X32, or the booth network can prove.
Write `none` only when the change touches no device and no network. The lists go in the PR body under `## Verification`.
