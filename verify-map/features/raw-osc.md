# Raw OSC

A key sends one OSC message to the X32: an address and up to four arguments. It reaches each console parameter that has no action yet. The key shows the OK mark when the plugin sends the message, and an alert when it cannot.

## Sub-features

- `float` sends a float, and the fader moves.
- `int` sends an int, and the mute group goes on.
- `bad-address` shows an error line for an address with no leading slash, saves nothing, and shows an alert on a press.
- `bad-value` shows an error line for an int that is not a number, and saves nothing.
- `panel-reopen` shows the saved message when the panel opens again.
- `no-device` shows an alert on a key with no device.
- `silent-console` shows the OK mark when the console does not answer.
- `multi-action` sends the message on a press of a Multi Action.

## How to get to it (user POV)

- Drag the action `Raw OSC` to a key. The panel of the key opens.
- Add the X32 in the Devices part of the panel. Then pick `Device` and type `Address`.
- For each argument, pick `Int`, `Float`, or `Text`, and type the value. Leave the other rows on `None`.
- Press the key on the Stream Deck.

## Driving it with bun run verify

Preconditions: `bun run verify -- doctor` passes. Run `bun run verify -- raw-osc` for the whole feature, or one command below for one journey.

- **Float.** Add the X32, type `/ch/01/mix/fader` and the Float 0.5, and press the key. Run `bun run verify -- raw-osc/float`. The fake gets that one packet, and the fader is at step 512 of 1023. The host gets `showOk`.
- **Int.** Type `/config/mute/3` and the Int 1, and press the key. Run `bun run verify -- raw-osc/int`. The fake gets that one packet, and group 3 is muted.
- **Bad address.** Type `ch/01/mix/fader`, then press the key. Run `bun run verify -- raw-osc/bad-address`. The panel shows the error line, and the host gets no `setSettings`. The press gives `showAlert`, and the fake gets no write.
- **Bad value.** Type the Int `abc`. Run `bun run verify -- raw-osc/bad-value`. The panel shows the error line of the argument, and the host gets no `setSettings`.
- **Panel reopen.** Type a message, close the panel, and open it again. Run `bun run verify -- raw-osc/panel-reopen`. The panel shows the saved device, address, type, and value.
- **No device.** Press a key that has no device. Run `bun run verify -- raw-osc/no-device`. The host gets `showAlert` and no `showOk`. The fake gets no packet.
- **Silent console.** Pick a console that does not answer, then press the key. Run `bun run verify -- raw-osc/silent-console`. The host gets `showOk` and no `showAlert`.
- **Multi Action.** Put the action in a Multi Action, type the message of `float`, and press the Multi Action. Run `bun run verify -- raw-osc/multi-action`. The fake gets that one packet, and the host gets `showOk`.

## Gotchas

- UDP gives no answer. A console that is off, or an address that the console does not know, still gives the OK mark.
- The console has 1024 fader steps. The packet holds 0.5 exactly, and the fake holds the nearest step, 0.5005.
- The panel saves the key only when the address and each argument are valid. After an error, a press still sends the last saved message.
- The type matters to the console. A fader needs a Float, also for 0 and 1.
- A message with no arguments is a query. The key does not show the answer.
- The panel closes the gap of a `None` row between two arguments when it opens again.
- The console sends no change back to its sender. After a write, the plugin reads the address of each visible mute key and Recorder key of that console.
- The plugin holds one shared `/xremote` subscription on each X32, so a journey counts only the writes. The tests of `createRawOscKeys` count each packet of this action alone.
- The silent console keeps no packet log, so `silent-console-packets.jsonl` is empty.

### Unverified until a test in the real Stream Deck app

- The app shows the action `Raw OSC` in the list, with its icon.
- The key shows the OK mark and the alert on the hardware.

### Unverified until a church-booth smoke test

- The real console accepts a message that the volunteer types.
