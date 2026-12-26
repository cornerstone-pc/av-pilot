---
name: verify-av-pilot
description: Drive the compiled av-pilot plugin and its settings panel as a booth volunteer does, against the localhost device fakes, and prove that a key press sends the right packet. Use to prove a change of a Stream Deck action, the settings panel, or a device client of this repo, or when Brian asks to see a feature work.
argument-hint: "[<feature>]"
---

# Verify av-pilot

The harness in `verify/` runs the compiled `plugin.js` on Node.js 24 and opens the real settings panel in a headless browser.
A stand-in for the Stream Deck app sends the messages of the app to both. The devices are the fakes in `test/fakes/`.
Never point a run at a real device. The harness refuses each device host other than `127.0.0.1`.

Read `verify-map/features/README.md` first, then the file of the feature that you prove. Run each command at the root of the worktree.

## Launch

1. Run `bun install`, then `bun run build`. A run drives the last build, so build again after each change.
2. Start no server by hand. Each journey starts its own host, plugin, browser, and fakes on free ports, and stops them at the end.
   The step `Launch` passes when the plugin is registered and has sent its first message.

Two runs can go at the same time, in one worktree or in two, unless both sign in to Spotify.
The sign-in callback uses the fixed port 43821. Run the features `spotify-sign-in`, `play-at-timestamp`, and `play-pause` one after the other.

## Doctor

Run `bun run verify -- doctor`. It changes nothing. Each run starts with the same checks, and stops with exit code 2 when one fails.

- `Node.js 24`: the major version comes from the manifest. The harness never uses another one.
- `compiled plugin`: the build exists and is newer than `src/`. If not, run `bun run build`.
- `Playwright chromium`: the browser starts. If not, run `bunx playwright install chromium`. This downloads the browser.

## Drive

- `bun run verify -- list` prints each feature and each journey.
- `bun run verify -- <feature> --evidence <dir>` runs each journey of the feature.
- `bun run verify -- <feature>/<journey> --evidence <dir>` runs one journey.

Each line starts with `pass` or `FAIL` and gives the journey, the user action, and the proof. The last line starts with `PASS` or `FAIL`.
Exit code 0 is a pass, 1 is a failed journey, and 2 is a wrong command or a failed Doctor.
A failed step stops its journey, and the next journey starts. If the product is wrong, never change the journey to make it pass.

## Evidence

The default folder is `.scratch/verify/<timestamp>/`. With `--evidence`, name a folder that is empty or does not exist.

- `result.txt`: each line of the run.
- `<journey>/host-messages.jsonl`: each message between the host, the plugin, and the panel.
- `<journey>/<fake>-packets.jsonl`: each packet that the fake got, as hex and decoded.
- `<journey>/panel-*.png`: the panel. `panel-failure.png` shows it at the failed step.
- `<journey>/plugin-logs/` and `<journey>/plugin-output.txt`: the log and the output of the plugin.

A proof is the packet, the state of the fake, and the message at the host together.
The run ends with two `Unverified` lists from the feature file. Copy both to your report. A green run is never the church check.

## Cleanup

The harness stops only the processes that it started, also after a failure, `Ctrl+C`, or `SIGTERM`. The evidence stays.
After `SIGKILL`, find the pid of the plugin on the `Launch` line of `result.txt`. Stop only that pid.

## Helpers

- `verify/main.ts` is the command. `verify/stream-deck-host.ts` is the stand-in for the app.
- To add a journey, add it to `verify/journeys/` and to the feature file. A test compares the two.
- To add a device fake, add its start to `verify/device-fakes.ts` with `packetLog` and `stop`. Then add it to `Stage` in `verify/stage.ts`.
- When a feature changes, change its feature file in the same PR.
