# Channel Mute

A key mutes, unmutes, or toggles one strip of the X32: a channel, an aux input, a bus, or Main LR. The key shows the live state of the strip, and an alert when the X32 does not answer.

## Sub-features

- `mute` mutes the strip, and keeps it muted on a second press.
- `unmute` unmutes a muted strip.
- `toggle` changes the strip to the opposite state on each press.
- `console-change` shows a change that someone makes at the console.
- `restart` shows the state of the console again after a restart of the plugin.
- `panel-reopen` shows the saved choices when the panel opens again.
- `no-device` shows an alert on a key with no device.
- `silent-console` shows an alert when the console does not answer.
- `multi-action` unmutes the strip on a press of a Multi Action.

## How to get to it (user POV)

- Drag the action `Channel Mute` to a key. The panel of the key opens.
- Add the X32 in the Devices part of the panel. Then pick `Device`, `Strip`, and `Mode`.
- Press the key on the Stream Deck.

## Driving it with bun run verify

Preconditions: `bun run verify -- doctor` passes. Run `bun run verify -- mute-channel` for the whole feature, or one command below for one journey.

- **Mute.** Add the X32, pick Aux In 5 and `Mute`, and press the key two times. Run `bun run verify -- mute-channel/mute`. Each press sends one `/auxin/05/mix/on` packet with int 0. The strip is muted at the fake, and the host gets `setImage` with `muted.png`.
- **Unmute.** Mute Aux In 5 at the console, then press a key in the mode `Unmute`. Run `bun run verify -- mute-channel/unmute`. The press sends one packet with int 1. The strip is live, and the host gets `setImage` with `live.png`.
- **Toggle.** Press a key in the mode `Toggle` two times. Run `bun run verify -- mute-channel/toggle`. The packets hold int 0, then int 1. The fake and the host follow.
- **Console change.** Mute and unmute Aux In 5 at the console, with no key press. Run `bun run verify -- mute-channel/console-change`. The host gets `setImage` with `muted.png`, then `setImage` with `live.png`.
- **Restart.** Mute Aux In 5 at the console, then start the plugin again. Run `bun run verify -- mute-channel/restart`. With no key press, the host gets `setImage` with `muted.png`.
- **Panel reopen.** Pick the choices, close the panel, and open it again. Run `bun run verify -- mute-channel/panel-reopen`. The panel shows the saved device, strip, and mode.
- **No device.** Press a key that has no device. Run `bun run verify -- mute-channel/no-device`. The host gets `showAlert` and no `setImage`. The fake gets no packet.
- **Silent console.** Pick a console that does not answer, then press the key. Run `bun run verify -- mute-channel/silent-console`. The host gets `showAlert` and no `setImage`.
- **Multi Action.** Put the action in a Multi Action, pick `Unmute`, mute Aux In 5 at the console, and press the Multi Action. Run `bun run verify -- mute-channel/multi-action`. The press sends one packet with int 1. The strip is live, and the host gets `setImage` with `live.png`.

## Gotchas

- The int of a strip is the inverse of the int of a mute group. For `mix/on`, int 0 is muted and int 1 is live.
- The image names are the same for both mute actions: `muted.png` and `live.png`.
- A toggle press gives two `setImage` messages: the state before the press, then the state after it. Read the last one.
- A key with no settings shows an alert when it appears. That alert is not the answer to a press.
- The silent console keeps no packet log, so `silent-console-packets.jsonl` is empty. The reason of each alert is in `plugin-logs/`.
- The app does not keep a `setImage` image over a restart. The plugin sends the image again when the key appears.
- A custom icon of the user hides the image of the state.

### Unverified until a test in the real Stream Deck app

- The app shows the action `Channel Mute` in the list, with its icon.
- The key shows the Live icon, the Muted icon, and the alert icon on the hardware.
- A step in a Multi Action shows no state selector.
- A key and a Multi Action step from a plugin version with two states still work after the update.

### Unverified until a church-booth smoke test

- The strip that carries the music of the booth PC on the real console.
- The real X32 uses `mix/on` int 0 for muted.
- The real X32 sends a strip change at the console to the plugin through `/xremote`.
