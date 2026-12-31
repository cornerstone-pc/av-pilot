# AV Pilot verification map

This folder holds one recipe per feature of the plugin. Read this file first. Then read the file of the feature that you prove.

## Baseline

- Run `bun run build` in the worktree of the change. Then run `bun run verify -- doctor`. Each line must start with `ok`.
- Each journey starts from an empty state: no device, and one key with no settings on the deck.
- Each journey starts its own plugin, stand-in host, panel, and device fakes on free ports. Two runs can go at the same time, except two runs that sign in to Spotify: `spotify-sign-in`, `play-at-timestamp`, and `play-pause`.

## Rules of a recipe

- A step uses the control that the volunteer uses, by its label. No step writes the settings directly.
- A key press is the `keyDown` and `keyUp` message that the Stream Deck app sends.
- A journey with `isInMultiAction` drives a child of a Multi Action. The host sends `willAppear` before the press, with `isInMultiAction` true and no `coordinates`. The host has one child, so the order of two children stays a test in the real app.
- A journey can add a second key to the page. The panel and the press then use the key that the journey chooses.
- A proof is the packet at the fake, the state of the fake, and the message at the host. A screenshot alone is no proof.
- A device host is always `127.0.0.1`. The harness refuses each other host.
- A failed journey is a failed proof. Never weaken a journey to make it pass.

## The shape of a feature file

Each file has four sections, in this order: `Sub-features`, `How to get to it (user POV)`, `Driving it with bun run verify`, and `Gotchas`.
`Sub-features` lists each journey id. `Gotchas` ends with the two `Unverified` lists, which the harness prints after each run.
A test compares the journey ids of each file with the harness.

## Features

- [Group Mute](./mute-group.md) covers the three modes, the live state, and the alerts of the key.
- [Channel Mute](./mute-channel.md) covers the strip, the three modes, the live state, and the alerts of the key.
- [Fade Fader](./fade-fader.md) covers the strip, the level, the duration, the second fade, and the marks of the key.
- [Raw OSC](./raw-osc.md) covers the address, the arguments, the errors of the panel, and the marks of the key.
- [Recorder](./recorder.md) covers the three modes, the live state, the elapsed time, and the alerts of the key.
- [Device setup form](./device-form.md) covers the add, the edit, the removal, and the errors of a device.
- [Camera presets](./camera-presets.md) covers the recall, the one-second hold of the save, and the preset field.
- [Spotify sign-in](./spotify-sign-in.md) covers the Spotify device, the sign-in, the sign-out, and the warning before the end.
- [Play at Timestamp](./play-at-timestamp.md) covers the playlist list, the track link, the start time, the random song, the playback device, the errors of the panel, and the marks of the key.
- [Play or Pause](./play-pause.md) covers the three modes, the pause with nothing in playback, and the marks of the key.
- [Stream View](./stream-view.md) covers the cover scene, the camera preset, the record of the last preset, the second press, the stopped devices, and the scene list.
- [Mic State](./mic-state.md) covers the three choices of each mute group, the order of the packets, the marks of the key, and the One Speaker switch.
