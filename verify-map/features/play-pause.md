# Play or Pause

A key plays, pauses, or toggles the playback of Spotify. Play resumes the playback where it stopped. The key shows the OK mark when Spotify does the command, or when the playback already has that state. It shows an alert in each other case, and the plugin log gives the reason. The key does not follow a change in the Spotify app.

## Sub-features

- `pause` pauses the song, and a second press keeps it paused with the OK mark.
- `play` resumes the song at the same position, and a second press keeps it in playback with the OK mark.
- `toggle` reads the playback, then sends the opposite on each press.
- `pause-nothing` shows the OK mark when nothing is in playback, also with no active device.
- `no-active-device` shows an alert and logs `no-active-device` in the mode Play.
- `no-premium` shows an alert and logs the reason `PREMIUM_REQUIRED`.
- `not-signed-in` shows an alert and logs `not-signed-in` with no sign-in.
- `sign-in-ended` shows an alert, logs `sign-in-ended`, and shows `Not signed in` in the open panel.
- `panel-reopen` shows the saved device and mode again.
- `multi-action` pauses the song, then plays it, on a press of a Multi Action.

## How to get to it (user POV)

- Drag the action `Play or Pause` to a key. The panel of the key opens.
- Add a Spotify device in the Devices part, and choose `Sign in`. Then pick it in `Device`.
- Pick `Mode`: `Play`, `Pause`, or `Toggle`.
- Press the key on the Stream Deck.

## Driving it with bun run verify

Preconditions: `bun run verify -- doctor` passes. Run `bun run verify -- play-pause` for the whole feature, or one command below for one journey.

- **Pause.** Play a song at the fake, pick `Pause`, and press the key two times. Run `bun run verify -- play-pause/pause`. The first press sends only `PUT /v1/me/player/pause`, and the fake reports the song as paused. Each press gives `showOk`.
- **Play.** Pause a song at the fake, pick `Play`, and press the key two times. Run `bun run verify -- play-pause/play`. The first press sends only `PUT /v1/me/player/play` with no body. The fake plays the same track at the same position. Each press gives `showOk`.
- **Toggle.** Play a song at the fake, pick `Toggle`, and press the key two times. Run `bun run verify -- play-pause/toggle`. Each press sends `GET /v1/me/player` first. The first press then sends the pause, and the second press sends the play.
- **Pause nothing.** Press a key in the mode `Pause` with no song at the fake, then with no device at the fake. Run `bun run verify -- play-pause/pause-nothing`. The host gets `showOk` and no `showAlert` for each press.
- **No active device.** The fake reports no device, then press the key in the mode `Play`. Run `bun run verify -- play-pause/no-active-device`. The host gets `showAlert`, and the log shows `no-active-device`.
- **No Premium.** The fake refuses the account, then press the key. Run `bun run verify -- play-pause/no-premium`. The host gets `showAlert`, and the log shows `PREMIUM_REQUIRED`.
- **Not signed in.** Add the device with no sign-in, then press the key. Run `bun run verify -- play-pause/not-signed-in`. The host gets `showAlert`, the log shows `not-signed-in`, and the fake gets no request.
- **Sign-in ended.** The fake forgets the sign-in, then press the key. Run `bun run verify -- play-pause/sign-in-ended`. The host gets `showAlert`, the log shows `sign-in-ended`, and the open panel shows `Not signed in`.
- **Panel reopen.** Pick the choices, close the panel, and open it again. Run `bun run verify -- play-pause/panel-reopen`. The panel shows the saved device and mode.
- **Multi Action.** Put the action in a Multi Action, pick `Pause`, and press the Multi Action. Then pick `Play` and press it again. Run `bun run verify -- play-pause/multi-action`. The first press sends only the pause, and the second press sends only the play.

## Gotchas

- Each journey except `not-signed-in` signs in first, and the callback port 43821 is fixed. Two runs that sign in to Spotify cannot go at the same time.
- Spotify answers 403 to a pause of a paused song and to a play of a song that plays. After a 403, the plugin reads the playback one time. The key shows the OK mark when the playback already has the state of the command.
- The client reads each 404 of a pause as `no-active-device`, and the key shows the OK mark for it.
- The plugin does not poll Spotify. The mode `Toggle` reads the playback only on a press.

### Unverified until a test in the real Stream Deck app

- The app shows the action `Play or Pause` in the list, with its icon.
- The key shows the OK mark and the alert on the hardware.

### Unverified until a church-booth smoke test

- One live run on Brian's Mac with the real account: `Pause` stops the song, and `Play` resumes it at the same position.
- The real answer of Spotify to a pause with nothing in playback, and to a play of a song that plays.
- The time until the real `GET /v1/me/player` shows a change. Two fast presses in the mode `Toggle` can read the old state.
