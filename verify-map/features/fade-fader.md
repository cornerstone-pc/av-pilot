# Fade Fader

A key fades one strip of the X32 to a level: a channel, an aux input, a bus, or Main LR. The key shows the OK mark at the start of the fade, and an alert when the fade cannot start.

## Sub-features

- `fade` fades the strip to the level in the duration, and shows the OK mark at the start.
- `instant` sends one write for a duration of 0.
- `second-fade` stops the first fade of the strip when a second fade starts.
- `out-of-range` shows an error line for a level or a duration out of range, and saves nothing.
- `panel-reopen` shows the saved choices when the panel opens again.
- `no-device` shows an alert on a key with no device.
- `silent-console` shows an alert when the console does not answer.
- `multi-action` fades the strip on a press of a Multi Action.

## How to get to it (user POV)

- Drag the action `Fade Fader` to a key. The panel of the key opens.
- Add the X32 in the Devices part of the panel. Then pick `Device` and `Strip`, and type `Level (dB)` and `Duration (s)`.
- Press the key on the Stream Deck.

## Driving it with bun run verify

Preconditions: `bun run verify -- doctor` passes. Run `bun run verify -- fade-fader` for the whole feature, or one command below for one journey.

- **Fade.** Add the X32, pick Aux In 5, type 0 dB and 3 s, and press the key. Run `bun run verify -- fade-fader/fade`. The host gets `showOk` while the fader is low. The levels at `/auxin/05/mix/fader` go up for 3 s. The last level is step 767 of 1023, which is 0 dB.- **Instant.** Type the duration 0 and press the key. Run `bun run verify -- fade-fader/instant`. The fake gets one write, and the host gets `showOk`.
- **Second fade.** Press the key, type -90 dB and 0.5 s during the fade, and press the key again. Run `bun run verify -- fade-fader/second-fade`. The fader goes down to 0. No write of the first fade comes after that, and the host gets no `showAlert`.
- **Out of range.** Type the level 11, then the duration 61. Run `bun run verify -- fade-fader/out-of-range`. The panel shows the error line of the field, and the host gets no `setSettings`.
- **Panel reopen.** Type -7.5 dB and 1.5 s, close the panel, and open it again. Run `bun run verify -- fade-fader/panel-reopen`. The panel shows the saved device, strip, level, and duration.
- **No device.** Press a key that has no device. Run `bun run verify -- fade-fader/no-device`. The host gets `showAlert` and no `showOk`. The fake gets no packet.
- **Silent console.** Pick a console that does not answer, then press the key. Run `bun run verify -- fade-fader/silent-console`. The host gets `showAlert` and no `showOk`.
- **Multi Action.** Put the action in a Multi Action, type 0 dB and 3 s, and press the Multi Action. Run `bun run verify -- fade-fader/multi-action`. The host gets `showOk` while the fader is low, and the fader ends at 0 dB.

## Gotchas

- The console has 1024 fader steps. The plugin sends the exact target, and the fake holds the nearest step. 0 dB is 0.7498, not 0.75.
- The panel saves the key only when the level and the duration are both valid. An empty field shows its error line.
- The OK mark means that the console answered and the fade started. It does not mean that the fade ended.
- The plugin holds one shared `/xremote` subscription on each X32, so a journey shows that packet. The test `holds no subscription to the changes of the console` covers this action alone.
- A fade that a second fade replaces shows no alert.
- The harness has one key, so `second-fade` changes the settings of that key. The test `stops the first fade when a second key fades the same strip` covers two keys.
- A fader that already has the level gets no write. The key shows the OK mark.
- The silent console keeps no packet log, so `silent-console-packets.jsonl` is empty. The reason of each alert is in `plugin-logs/`.

### Unverified until a test in the real Stream Deck app

- The app shows the action `Fade Fader` in the list, with its icon.
- The key shows the OK mark and the alert on the hardware.
- A press inside a Multi Action goes to the next step while the fade runs.

### Unverified until a church-booth smoke test

- The fade sounds smooth in the room.
- The levels for "music up" and "music down" that the church wants.
- The strip that carries the music of the booth PC on the real console.
