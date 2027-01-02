# Mic State

A key sets the six mute groups of the X32 in one press. Each group has the choice `No change`, `Mute`, or `Unmute`. The key shows the OK mark when each changed group has the chosen state, and an alert when one does not.

The key `One Speaker` is a switch for a Sunday with one mic for the presider and the preacher. While it is on, a `Mic State` step that unmutes the group not in use unmutes the group in use instead, and mutes the group not in use.

## Sub-features

- `set` sends the mutes, then the unmutes, and leaves the groups with `No change` alone.
- `mute-all` mutes the six groups.
- `no-change` sends nothing, and shows the OK mark.
- `panel-reopen` shows the six saved choices when the panel opens again.
- `no-device` shows an alert on a key with no device.
- `silent-console` shows an alert when the console does not answer.
- `multi-action` sets the groups on a press of a Multi Action.
- `fast-presses` ends in the state of the second key after two fast presses.
- `group-mute-follows` shows the new state on a `Group Mute` key of the same page.
- `one-speaker-on` moves the unmute of group 2 to group 3 while the switch is on.
- `one-speaker-off` leaves the step as it is after a second press of the switch.
- `one-speaker-preach` leaves a step that mutes group 2 and unmutes group 3 as it is.
- `one-speaker-silent` leaves a step that mutes both groups as it is.
- `one-speaker-restart` keeps the switch on over a restart of the plugin.

## How to get to it (user POV)

- Drag the action `Mic State` to a key or to a Multi Action. The panel of the key opens.
- Add the X32 in the Devices part of the panel. Then pick `Device`.
- Pick `No change`, `Mute`, or `Unmute` for `Group 1` to `Group 6`.
- Press the key on the Stream Deck.
- For the switch, drag the action `One Speaker` to a key and pick `Device`. `Group not in use` starts at 2, and `Group in use` starts at 3.
- Press the `One Speaker` key. The key is white while the switch is on. The next press of a `Mic State` key applies it.

## Driving it with bun run verify

Preconditions: `bun run verify -- doctor` passes. Run `bun run verify -- mic-state` for the whole feature, or one command below for one journey.

- **Set.** Pick `Unmute` for group 1, `Mute` for groups 2, 3, and 4, and `No change` for groups 5 and 6. Mute group 1 at the console, then press the key. Run `bun run verify -- mic-state/set`. The fake gets `/config/mute/2`, `/3`, and `/4` with int 1, then `/config/mute/1` with int 0. It gets no packet for groups 5 and 6. The host gets `showOk`.
- **Mute all.** Pick `Mute` in each row, and press the key. Run `bun run verify -- mic-state/mute-all`. The six groups are muted at the fake, and the host gets `showOk`.
- **No change.** Leave `No change` in each row, and press the key. Run `bun run verify -- mic-state/no-change`. The fake gets no write, and the host gets `showOk`.
- **Panel reopen.** Pick the choices of `set`, close the panel, and open it again. Run `bun run verify -- mic-state/panel-reopen`. The panel shows the saved device and the six choices.
- **No device.** Press a key that has no device. Run `bun run verify -- mic-state/no-device`. The host gets `showAlert` and no `showOk`. The fake gets no packet.
- **Silent console.** Pick a console that does not answer, then press the key. Run `bun run verify -- mic-state/silent-console`. The host gets `showAlert` and no `showOk`. The log of the plugin shows the timeout.
- **Multi Action.** Put the action in a Multi Action, pick the choices of `set`, and press the Multi Action. Run `bun run verify -- mic-state/multi-action`. The fake gets the packets of `set`, and the host gets `showOk`.
- **Fast presses.** Pick `Mute` for groups 1 and 2 and `Unmute` for group 3. Add a second `Mic State` key, and pick `Unmute` for group 1 and `Mute` for groups 2 and 3. Press the added key, then the first key, with no wait. Run `bun run verify -- mic-state/fast-presses`. The fake gets each write of the added key before the writes of the first key. Groups 1 and 2 are muted, group 3 is live, and the host gets two `showOk`.
- **Group Mute follows.** Add a `Group Mute` key for group 2 to the same page, then press the `Mic State` key. Run `bun run verify -- mic-state/group-mute-follows`. The `Group Mute` key gets `setImage` with `muted.png`.
- **One Speaker on.** Pick `Unmute` for group 2 and `Mute` for group 3. Add a `One Speaker` key and press it, then press the `Mic State` key. Run `bun run verify -- mic-state/one-speaker-on`. The switch key gets `setImage` with `on.png`, and its press sends no write. The fake then gets `/config/mute/2` with int 1 and `/3` with int 0.
- **One Speaker off.** Do the same, but press the `One Speaker` key two times. Run `bun run verify -- mic-state/one-speaker-off`. The switch key gets `setImage` with `off.png`. Group 3 is muted at the fake, and group 2 is live.
- **One Speaker preach.** Pick `Mute` for group 2 and `Unmute` for group 3, turn the switch on, and press the `Mic State` key. Run `bun run verify -- mic-state/one-speaker-preach`. Group 2 is muted at the fake, and group 3 is live.
- **One Speaker silent.** Pick `Mute` for groups 2 and 3, turn the switch on, and press the `Mic State` key. Run `bun run verify -- mic-state/one-speaker-silent`. Both groups are muted at the fake.
- **One Speaker restart.** Turn the switch on with the choices of `one-speaker-on`, and start the plugin again. Run `bun run verify -- mic-state/one-speaker-restart`. The switch key gets `setImage` with `on.png` with no press. The `Mic State` key then gives the packets of `one-speaker-on`.

## Gotchas

- The key has one image. It does not show the live state of the groups.
- A key with `No change` in each row does not ask the console, so it shows the OK mark also when the console is off.
- After an alert, some groups can have the chosen state. The log of the plugin names the reason.
- The plugin reads each changed group back after the last write. The `Group Mute` keys use the same replies.
- With the switch on, a step with `Unmute` for the group not in use changes both groups, also when the group in use has `No change`. A step with `No change` or `Mute` for the group not in use stays as it is.
- The switch has no effect on `Group Mute` and `Channel Mute`.
- One X32 has one switch and one pair of groups. Each `One Speaker` key of that X32 shows the same switch.
- A change of the groups in the panel with the switch on applies at the next `Mic State` press. A press with the same group in both rows shows an alert.
- A press waits for the press before it on the same X32. With a console that does not answer, each press in the line takes up to 1 s.
- The silent console keeps no packet log, so `silent-console-packets.jsonl` is empty.

### Unverified until a test in the real Stream Deck app

- The app shows the action `Mic State` in the list, with its icon.
- A step in a Multi Action shows no state selector.
- The key shows the OK mark and the alert on the hardware.
- The app shows the action `One Speaker` in the list, with its icon.
- The `One Speaker` key shows the switch, and keeps it over a restart of the app.

### Unverified until a church-booth smoke test

- One press sets the six real mute groups, and the iPad shows the same state.
- The booth network carries each packet, and each reply arrives before the time limit of 1 s.
