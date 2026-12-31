# Mic State

A key sets the six mute groups of the X32 in one press. Each group has the choice `No change`, `Mute`, or `Unmute`. The key shows the OK mark when each changed group has the chosen state, and an alert when one does not.

## Sub-features

- `set` sends the mutes, then the unmutes, and leaves the groups with `No change` alone.
- `mute-all` mutes the six groups.
- `no-change` sends nothing, and shows the OK mark.
- `panel-reopen` shows the six saved choices when the panel opens again.
- `no-device` shows an alert on a key with no device.
- `silent-console` shows an alert when the console does not answer.
- `multi-action` sets the groups on a press of a Multi Action.
- `group-mute-follows` shows the new state on a `Group Mute` key of the same page.

## How to get to it (user POV)

- Drag the action `Mic State` to a key or to a Multi Action. The panel of the key opens.
- Add the X32 in the Devices part of the panel. Then pick `Device`.
- Pick `No change`, `Mute`, or `Unmute` for `Group 1` to `Group 6`.
- Press the key on the Stream Deck.

## Driving it with bun run verify

Preconditions: `bun run verify -- doctor` passes. Run `bun run verify -- mic-state` for the whole feature, or one command below for one journey.

- **Set.** Pick `Unmute` for group 1, `Mute` for groups 2, 3, and 4, and `No change` for groups 5 and 6. Mute group 1 at the console, then press the key. Run `bun run verify -- mic-state/set`. The fake gets `/config/mute/2`, `/3`, and `/4` with int 1, then `/config/mute/1` with int 0. It gets no packet for groups 5 and 6. The host gets `showOk`.
- **Mute all.** Pick `Mute` in each row, and press the key. Run `bun run verify -- mic-state/mute-all`. The six groups are muted at the fake, and the host gets `showOk`.
- **No change.** Leave `No change` in each row, and press the key. Run `bun run verify -- mic-state/no-change`. The fake gets no write, and the host gets `showOk`.
- **Panel reopen.** Pick the choices of `set`, close the panel, and open it again. Run `bun run verify -- mic-state/panel-reopen`. The panel shows the saved device and the six choices.
- **No device.** Press a key that has no device. Run `bun run verify -- mic-state/no-device`. The host gets `showAlert` and no `showOk`. The fake gets no packet.
- **Silent console.** Pick a console that does not answer, then press the key. Run `bun run verify -- mic-state/silent-console`. The host gets `showAlert` and no `showOk`. The log of the plugin shows the timeout.
- **Multi Action.** Put the action in a Multi Action, pick the choices of `set`, and press the Multi Action. Run `bun run verify -- mic-state/multi-action`. The fake gets the packets of `set`, and the host gets `showOk`.
- **Group Mute follows.** Add a `Group Mute` key for group 2 to the same page, then press the `Mic State` key. Run `bun run verify -- mic-state/group-mute-follows`. The `Group Mute` key gets `setImage` with `muted.png`.

## Gotchas

- The key has one image. It does not show the live state of the groups.
- A key with `No change` in each row does not ask the console, so it shows the OK mark also when the console is off.
- After an alert, some groups can have the chosen state. The log of the plugin names the reason.
- The plugin reads each changed group back after the last write. The `Group Mute` keys use the same replies.
- The silent console keeps no packet log, so `silent-console-packets.jsonl` is empty.

### Unverified until a test in the real Stream Deck app

- The app shows the action `Mic State` in the list, with its icon.
- A step in a Multi Action shows no state selector.
- The key shows the OK mark and the alert on the hardware.

### Unverified until a church-booth smoke test

- One press sets the six real mute groups, and the iPad shows the same state.
- The booth network carries each packet, and each reply arrives before the time limit of 1 s.
