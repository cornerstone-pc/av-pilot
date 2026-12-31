# Group Mute

A key mutes, unmutes, or toggles one mute group of the X32. The key shows the live state of the group, and an alert when the X32 does not answer.

## Sub-features

- `mute` mutes the group, and keeps it muted on a second press.
- `unmute` unmutes a muted group.
- `toggle` changes the group to the opposite state on each press.
- `console-change` shows a change that someone makes at the console.
- `restart` shows the state of the console again after a restart of the plugin.
- `panel-reopen` shows the saved choices when the panel opens again.
- `no-device` shows an alert on a key with no device.
- `silent-console` shows an alert when the console does not answer.
- `multi-action` mutes the group on a press of a Multi Action.

## How to get to it (user POV)

- Drag the action `Group Mute` to a key. The panel of the key opens.
- Add the X32 in the Devices part of the panel. Then pick `Device`, `Group`, and `Mode`.
- Press the key on the Stream Deck.

## Driving it with bun run verify

Preconditions: `bun run verify -- doctor` passes. Run `bun run verify -- mute-group` for the whole feature, or one command below for one journey.

- **Mute.** Add the X32, pick group 4 and `Mute`, and press the key two times. Run `bun run verify -- mute-group/mute`. Each press sends one `/config/mute/4` packet with int 1. The group is muted at the fake, and the host gets `setImage` with `muted.png`.
- **Unmute.** Mute group 4 at the console, then press a key in the mode `Unmute`. Run `bun run verify -- mute-group/unmute`. The press sends one packet with int 0. The group is live, and the host gets `setImage` with `live.png`.
- **Toggle.** Press a key in the mode `Toggle` two times. Run `bun run verify -- mute-group/toggle`. The packets hold int 1, then int 0. The fake and the host follow.
- **Console change.** Mute and unmute group 4 at the console, with no key press. Run `bun run verify -- mute-group/console-change`. The host gets `setImage` with `muted.png`, then `setImage` with `live.png`.
- **Restart.** Mute group 4 at the console, then start the plugin again. Run `bun run verify -- mute-group/restart`. With no key press, the host gets `setImage` with `muted.png`.
- **Panel reopen.** Pick the choices, close the panel, and open it again. Run `bun run verify -- mute-group/panel-reopen`. The panel shows the saved device, group, and mode.
- **No device.** Press a key that has no device. Run `bun run verify -- mute-group/no-device`. The host gets `showAlert` and no `setImage`. The fake gets no packet.
- **Silent console.** Pick a console that does not answer, then press the key. Run `bun run verify -- mute-group/silent-console`. The host gets `showAlert` and no `setImage`.
- **Multi Action.** Put the action in a Multi Action, pick `Mute`, and press the Multi Action. Run `bun run verify -- mute-group/multi-action`. The press sends one packet with int 1. The group is muted, and the host gets `setImage` with `muted.png`.

## Gotchas

- A toggle press gives two `setImage` messages: the state before the press, then the state after it. Read the last one.
- A key with no settings shows an alert when it appears. That alert is not the answer to a press.
- The silent console keeps no packet log, so `silent-console-packets.jsonl` is empty. The reason of each alert is in `plugin-logs/`.
- The app does not keep a `setImage` image over a restart. The plugin sends the image again when the key appears.
- A custom icon of the user hides the image of the state.

### Unverified until a test in the real Stream Deck app

- The app starts the plugin with its own Node.js 24, and shows the action `Group Mute` in the list.
- The key shows the Live icon, the Muted icon, and the alert icon on the hardware.
- The app keeps the settings of the key and the devices after a restart.
- A step in a Multi Action shows no state selector.
- A key and a Multi Action step from a plugin version with two states still work after the update.

### Unverified until a church-booth smoke test

- The firmware of the real X32 accepts the `/config/mute` packet and mutes the group.
- The real X32 sends a change at the console to the plugin through `/xremote`.
- The booth network carries the packets both ways, and the reply arrives before the time limit of 1 s.
