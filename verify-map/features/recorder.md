# Recorder

A key starts, stops, or toggles the USB recorder of the X32. The key shows a red image and the elapsed time while the console records. It shows an alert when no USB stick is mounted, when the console does not answer, or when the console does not go to the wanted state. The plugin log gives the reason.

## Sub-features

- `record` starts a recording, and sends no second start on a second press.
- `stop` ends a recording, and sends nothing when the console does not record.
- `stop-playback` sends nothing when the console plays a file.
- `toggle` starts a recording, then ends it.
- `no-usb-stick` shows an alert, logs `no-usb-stick`, and starts no recording.
- `not-recording` shows an alert and logs `not-recording` when the console does not start.
- `console-change` shows a start and a stop that someone makes at the console.
- `elapsed-time` shows the elapsed time as the title, and clears it at the end of the recording.
- `restart` shows the state of the console again after a restart of the plugin.
- `panel-reopen` shows the saved choices when the panel opens again.
- `no-device` shows an alert on a key with no device.
- `silent-console` shows an alert when the console does not answer.
- `multi-action` starts a recording, then ends it, on a press of a Multi Action.

## How to get to it (user POV)

- Drag the action `Recorder` to a key. The panel of the key opens.
- Add the X32 in the Devices part of the panel. Then pick `Device` and `Mode`: `Record`, `Stop`, or `Toggle`.
- Press the key on the Stream Deck.

## Driving it with bun run verify

Preconditions: `bun run verify -- doctor` passes. Run `bun run verify -- recorder` for the whole feature, or one command below for one journey.

- **Record.** Add the X32, pick `Record`, and press the key two times. Run `bun run verify -- recorder/record`. The first press sends one `/-stat/tape/state` packet with int 4. The fake is in state 4, and the host gets `setImage` with `recording.png`. The second press sends no write and gives no alert.
- **Stop.** Start a recording at the console, then press a key in the mode `Stop` two times. Run `bun run verify -- recorder/stop`. The first press sends one packet with int 0, and the host gets `setImage` with `idle.png`. The second press sends no write and gives no alert.
- **Stop during a playback.** Play a file at the console, then press a key in the mode `Stop`. Run `bun run verify -- recorder/stop-playback`. The press sends no write, and the fake stays in state 2.
- **Toggle.** Press a key in the mode `Toggle` two times. Run `bun run verify -- recorder/toggle`. The packets hold int 4, then int 0. The fake and the host follow.
- **No USB stick.** The fake reports no stick, then press the key. Run `bun run verify -- recorder/no-usb-stick`. The host gets `showAlert`, the fake gets no write, and the log shows `no-usb-stick`.
- **Not recording.** The fake accepts the write and stays in state 0. Run `bun run verify -- recorder/not-recording`. The host gets `showAlert` after about 2 seconds, and the log shows `not-recording`.
- **Console change.** Start and stop the recorder at the console, with no key press. Run `bun run verify -- recorder/console-change`. The host gets `setImage` with `recording.png`, then `setImage` with `idle.png`.
- **Elapsed time.** Start a recording at the console, then change `/-stat/tape/etime` to int 75. Run `bun run verify -- recorder/elapsed-time`. The host gets `setTitle` with `1:15`. After the stop, it gets `setTitle` with no title.
- **Restart.** Start a recording at the console, then start the plugin again. Run `bun run verify -- recorder/restart`. With no key press, the host gets `setImage` with `recording.png`.
- **Panel reopen.** Pick the choices, close the panel, and open it again. Run `bun run verify -- recorder/panel-reopen`. The panel shows the saved device and mode.
- **No device.** Press a key that has no device. Run `bun run verify -- recorder/no-device`. The host gets `showAlert` and no `setImage`. The fake gets no packet.
- **Silent console.** Pick a console that does not answer, then press the key. Run `bun run verify -- recorder/silent-console`. The host gets `showAlert` and no `setImage`.
- **Multi Action.** Put the action in a Multi Action, pick `Record`, and press the Multi Action. Then pick `Stop` and press it again. Run `bun run verify -- recorder/multi-action`. The packets hold int 4, then int 0.

## Gotchas

- Each press reads the state first. That read gives a `setImage` with the state before the press. Read the last one.
- After a write, the plugin reads the state each 100 ms until the console has the wanted state. It stops after 20 waits, about 2 seconds.
- The mode `Stop` also ends a recording in state 3, Pause Record. The key shows the idle image in that state.
- The mode `Record` and the mode `Toggle` start a recording also when the console plays a file.
- A `setTitle` with no title gives the key its own title back. The Stream Deck app does not show the elapsed time on a key with a custom title.
- The elapsed time comes only from the changes that the console sends. A key that appears during a recording gets it with the next change.
- A key with no settings shows an alert when it appears. That alert is not the answer to a press.
- The silent console keeps no packet log, so `silent-console-packets.jsonl` is empty. The reason of each alert is in `plugin-logs/`.
- The app does not keep a `setImage` image over a restart. The plugin sends the image again when the key appears.
- A custom icon of the user hides the image of the state.

### Unverified until a test in the real Stream Deck app

- The app shows the action `Recorder` in the list, with its icon.
- The key shows the idle image, the red image, the elapsed time, and the alert icon on the hardware.
- The steps of a real Multi Action with a Delay before the step `Stop`.
- A step in a Multi Action shows no state selector.
- A key and a Multi Action step from a plugin version with two states still work after the update.

### Unverified until a church-booth smoke test

- The real X32 goes from Stop to Record with one write of int 4, and makes a new file on the stick.
- The real X32 reports `/-stat/usbmounted` 1 for the stick that the church uses.
- The real X32 sends a change of `/-stat/tape/state` to the plugin through `/xremote`, also when the volunteer uses the recorder screen of the console.
- The time between the write and the state 4 on the real console is shorter than the 2 seconds of the check.
- The report of the console when the stick is full.
- The real X32 sends `/-stat/tape/etime` each second through `/xremote` while it records.
