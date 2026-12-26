# Play at Timestamp

A key starts one track of one Spotify playlist at a start time. Each key has its own playlist, track, start time, and playback device. The key shows the OK mark when Spotify accepts the request, and an alert when it does not. The plugin log gives the reason.

## Sub-features

- `start-time` plays the track at 1:15.
- `no-start-time` plays the track from the start when the start time is empty.
- `playback-device` plays on the device that the volunteer picks.
- `not-signed-in` shows an alert and logs `not-signed-in` with no sign-in.
- `sign-in-ended` shows an alert, logs `sign-in-ended`, and shows `Not signed in` in the open panel.
- `no-active-device` shows an alert and logs `no-active-device`.
- `no-premium` shows an alert and logs the reason `PREMIUM_REQUIRED`.
- `bad-playlist-link` shows an error line for a track link in the playlist field, and saves nothing.
- `bad-track-link` shows an error line for a text that is not a link, and saves nothing.
- `bad-start-time` shows an error line for 1:75, and saves nothing.
- `panel-reopen` shows the saved choices again, also a playback device that Spotify does not report.

## How to get to it (user POV)

- Drag the action `Play at Timestamp` to a key. The panel of the key opens.
- Add a Spotify device in the Devices part, and choose `Sign in`. Then pick it in `Device`.
- In Spotify, copy the link of the playlist and the link of the track. Paste them in `Playlist link` and `Track link`.
- Type `Start time` as `m:ss`, or leave it empty for the start of the song.
- Leave `Playback device` on `Active device`, or pick a device from the list.
- Press the key on the Stream Deck.

## Driving it with bun run verify

Preconditions: `bun run verify -- doctor` passes. Run `bun run verify -- play-at-timestamp` for the whole feature, or one command below for one journey.

- **Start time.** Sign in, paste both links, type `1:15`, and press the key. Run `bun run verify -- play-at-timestamp/start-time`. The fake gets one play request with the `offset.uri` of the track and `position_ms` 75000, and plays that track there. The host gets `showOk`.
- **No start time.** Leave the start time empty and press the key. Run `bun run verify -- play-at-timestamp/no-start-time`. The request has `position_ms` 0.
- **Playback device.** Pick `Lobby Mac` and press the key. Run `bun run verify -- play-at-timestamp/playback-device`. The dropdown shows `Active device` and the two devices of the fake. The request URL ends with `?device_id=lobby-mac`.
- **Not signed in.** Add the device with no sign-in, then press the key. Run `bun run verify -- play-at-timestamp/not-signed-in`. The host gets `showAlert`, the log shows `not-signed-in`, and the fake gets no request.
- **Sign-in ended.** The fake forgets the sign-in, then press the key. Run `bun run verify -- play-at-timestamp/sign-in-ended`. The host gets `showAlert`, the log shows `sign-in-ended`, and the open panel shows `Not signed in`.
- **No active device.** The fake reports no device, then press the key. Run `bun run verify -- play-at-timestamp/no-active-device`. The host gets `showAlert`, and the log shows `no-active-device`.
- **No Premium.** The fake refuses the account, then press the key. Run `bun run verify -- play-at-timestamp/no-premium`. The host gets `showAlert`, and the log shows `PREMIUM_REQUIRED`.
- **Bad playlist link.** Paste a track link in `Playlist link`. Run `bun run verify -- play-at-timestamp/bad-playlist-link`. The panel shows the error line, and the host gets no `setSettings`.
- **Bad track link.** Type `Offering Song 2` in `Track link`. Run `bun run verify -- play-at-timestamp/bad-track-link`. The panel shows the error line, and the host gets no `setSettings`.
- **Bad start time.** Type `1:75`. Run `bun run verify -- play-at-timestamp/bad-start-time`. The panel shows the error line, and the host gets no `setSettings`.
- **Panel reopen.** Set each field, close the panel, and open it again. Run `bun run verify -- play-at-timestamp/panel-reopen`. The panel shows each choice. When the fake no longer reports `Lobby Mac`, the dropdown shows its id.

## Gotchas

- Each journey except `not-signed-in` signs in first, and the callback port 43821 is fixed. Two runs of this feature, or one run of it and one of `spotify-sign-in`, cannot go at the same time.
- The panel saves the key only when both links and the start time are valid. After an error, a press still plays the last saved choice.
- The panel asks for the playback devices after each sign-in status and after each pick of `Device`. Spotify reports only the devices with an open Spotify app.
- A device that Spotify reports with no id is not in the dropdown, because a request cannot name it.
- The client reads each 404 of a play request as `no-active-device`. A track that is not in the playlist, or a playback device that is gone, gives the same reason.
- The panel shows a start time of `0:00` as an empty field when it opens again.

### Unverified until a test in the real Stream Deck app

- The app shows the action `Play at Timestamp` in the list, with its icon.
- The key shows the OK mark and the alert on the hardware.
- A press inside a Multi Action plays the track.

### Unverified until a church-booth smoke test

- A press starts the track at the start time with a real Premium account and a real playback device, on Brian's Mac and on the booth PC.
- Whether `device_id` wakes an idle Spotify app.
- The real error of Spotify for an account without Premium.
