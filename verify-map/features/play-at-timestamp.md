# Play at Timestamp

A key starts one track of one Spotify playlist at a start time. With `Random song`, each press picks a track of the playlist at random, and each track has its own start time. Each key has its own playlist, songs, start times, and playback device. The key shows the OK mark when Spotify accepts the request, and an alert when it does not. The plugin log gives the reason.

## Sub-features

- `start-time` plays the track at 1:15.
- `no-start-time` plays the track from the start when the start time is empty.
- `playback-device` plays on the device that the volunteer picks.
- `not-signed-in` shows an alert and logs `not-signed-in` with no sign-in.
- `sign-in-ended` shows an alert, logs `sign-in-ended`, and shows `Not signed in` in the open panel.
- `no-active-device` shows an alert and logs `no-active-device`.
- `no-premium` shows an alert and logs the reason `PREMIUM_REQUIRED`.
- `bad-start-time` shows an error line for 1:75, and saves nothing.
- `playlist-list` shows the playlists of the account after the sign-in, and saves the playlist that the volunteer picks.
- `playlist-pages` shows each of 60 playlists.
- `playlist-not-listed` keeps a saved playlist that the account does not list, and a press still plays.
- `playlist-no-sign-in` keeps the saved playlist and asks for the sign-in.
- `song-list` shows the songs of the playlist, and plays the song that the volunteer picks.
- `song-list-change` shows the songs of another playlist, and saves nothing until the volunteer picks a song.
- `song-not-listed` keeps a saved song that is not in the playlist.
- `song-late-start` shows an error line for a start time after the end of the song, and saves nothing.
- `panel-reopen` shows the saved choices again, also a playback device that Spotify does not report.
- `random-song` plays more than one song in twenty presses, each song at its own start time.
- `random-song-late-start` shows an error line for a start time after the end of the song, and saves nothing.
- `random-song-added` plays a song that someone adds to the playlist later, from the start.
- `random-song-removed` never plays a song that someone removes from the playlist.
- `random-song-reopen` shows the songs and the saved start times again.
- `random-song-pages` lists a playlist of 25 songs in pages of 10, and saves the start times of every page.
- `multi-action` plays the track at 1:15 on a press of a Multi Action.

## How to get to it (user POV)

- Drag the action `Play at Timestamp` to a key. The panel of the key opens.
- Add a Spotify device in the Devices part, and choose `Sign in`. Then pick it in `Device`.
- Pick the playlist in `Playlist`. The list has the playlists that the account owns or follows. If a playlist is missing, follow it in the Spotify app.
- For one song, leave `Song` on `One song`. Then pick the song in `Track`. The list has the songs of the playlist.
- For a random song, pick `Random song` in `Song`. The songs of the playlist load. Type a start time next to each song that needs one. The list shows 10 songs per page. Choose `Next` or `Previous` for the other songs.
- For one song, type `Start time` as `m:ss`, or leave it empty for the start of the song.
- Leave `Playback device` on `Active device`, or pick a device from the list.
- Press the key on the Stream Deck.

## Driving it with bun run verify

Preconditions: `bun run verify -- doctor` passes. Run `bun run verify -- play-at-timestamp` for the whole feature, or one command below for one journey.

- **Start time.** Sign in, pick the playlist, pick the track, type `1:15`, and press the key. Run `bun run verify -- play-at-timestamp/start-time`. The fake gets one play request with the `offset.uri` of the track and `position_ms` 75000, and plays that track there. The host gets `showOk`.
- **No start time.** Leave the start time empty and press the key. Run `bun run verify -- play-at-timestamp/no-start-time`. The request has `position_ms` 0.
- **Playback device.** Pick `Lobby Mac` and press the key. Run `bun run verify -- play-at-timestamp/playback-device`. The dropdown shows `Active device` and the two devices of the fake. The request URL ends with `?device_id=lobby-mac`.
- **Not signed in.** Set up the key, choose `Sign out`, then press the key. Run `bun run verify -- play-at-timestamp/not-signed-in`. The host gets `showAlert`, the log shows `not-signed-in`, and the press sends no request to the fake.
- **Sign-in ended.** The fake forgets the sign-in, then press the key. Run `bun run verify -- play-at-timestamp/sign-in-ended`. The host gets `showAlert`, the log shows `sign-in-ended`, and the open panel shows `Not signed in`.
- **No active device.** The fake reports no device, then press the key. Run `bun run verify -- play-at-timestamp/no-active-device`. The host gets `showAlert`, and the log shows `no-active-device`.
- **No Premium.** The fake refuses the account, then press the key. Run `bun run verify -- play-at-timestamp/no-premium`. The host gets `showAlert`, and the log shows `PREMIUM_REQUIRED`.
- **Bad start time.** Type `1:75`. Run `bun run verify -- play-at-timestamp/bad-start-time`. The panel shows the error line, and the host gets no `setSettings`.
- **Playlist list.** Pick the device, sign in, pick the second playlist, and pick its first song. Run `bun run verify -- play-at-timestamp/playlist-list`. The dropdown shows the names of the three playlists of the fake. The fake gets `GET /v1/me/playlists?limit=50&offset=0`. The `setSettings` message has the `playlistUri` of the second playlist.
- **Playlist pages.** The fake has 60 playlists. Run `bun run verify -- play-at-timestamp/playlist-pages`. The fake gets a second request with `offset=50`, and the dropdown has 60 entries.
- **Playlist not listed.** The account of the fake unfollows the saved playlist. Open the panel again, then press the key. Run `bun run verify -- play-at-timestamp/playlist-not-listed`. The dropdown shows `Saved playlist (not in the list)`. The host gets `showOk`, and the fake plays the track.
- **Playlist with no sign-in.** Set up the key, and choose `Sign out`. Run `bun run verify -- play-at-timestamp/playlist-no-sign-in`. The dropdown shows only `Saved playlist (not in the list)`, and the panel shows `Sign in to see the playlists.` The panel shows the same when it opens again. The host gets no `setSettings`.
- **Song list.** Pick the playlist, pick `Offering Song 2` in `Track`, type `1:15`, and press the key. Run `bun run verify -- play-at-timestamp/song-list`. The dropdown shows the 3 songs of the fake, with no song chosen. The fake gets one play request with the `offset.uri` of that song and `position_ms` 75000. A pick of `Random song` and of `One song` again keeps the song. The fake gets one request for the songs in the whole journey.
- **Song list change.** Set up the key, then pick the second playlist. Run `bun run verify -- play-at-timestamp/song-list-change`. The dropdown shows the songs of that playlist, with no song chosen. The host gets no `setSettings` until the pick of `Greeting Song 1`.
- **Song not listed.** The fake removes the saved song. Open the panel again. Run `bun run verify -- play-at-timestamp/song-not-listed`. The dropdown shows `Saved song (not in the playlist)`. The panel accepts the start time `9:59`, because it does not know the length of that song.
- **Song late start.** Type `3:30` for a song of 3:00. Run `bun run verify -- play-at-timestamp/song-late-start`. The panel shows the error line, and the host gets no `setSettings`.
- **Panel reopen.** Set each field, close the panel, and open it again. Run `bun run verify -- play-at-timestamp/panel-reopen`. The panel shows each choice. When the fake no longer reports `Lobby Mac`, the dropdown shows its id.
- **Random song.** Pick the playlist, pick `Random song`, type `0:45` for `Offering Song 2`, and press the key twenty times. Run `bun run verify -- play-at-timestamp/random-song`. The panel lists the 3 songs. The play requests have more than one `offset.uri`. Song 2 has `position_ms` 45000, and each other song has 0.
- **Late start.** Type `3:30` for a song of 3:00. Run `bun run verify -- play-at-timestamp/random-song-late-start`. The panel shows the error line, and the host gets no `setSettings`.
- **Added song.** The fake adds `Offering Song 4` to the playlist, then press the key until it plays. Run `bun run verify -- play-at-timestamp/random-song-added`. The request of that song has `position_ms` 0.
- **Removed song.** The fake removes `Offering Song 2`, then press the key twenty times. Run `bun run verify -- play-at-timestamp/random-song-removed`. No play request names that song.
- **Random song reopen.** Close the panel, and open it again. Run `bun run verify -- play-at-timestamp/random-song-reopen`. The panel shows `Random song`, the 3 songs, `0:45` for song 2, and no page buttons.
- **Song pages.** The fake playlist gets 25 songs. Type a start time on page 1, choose `Next` two times, and type a start time on page 3. Run `bun run verify -- play-at-timestamp/random-song-pages`. The panel shows `Songs 21 to 25 of 25`, `Next` is disabled, and the `setSettings` message has both start times. An invalid start time on page 3 brings the panel back to that page. A pick of another playlist shows its songs.
- **Multi Action.** Put the action in a Multi Action, type `1:15`, and press the Multi Action. Run `bun run verify -- play-at-timestamp/multi-action`. The fake gets one play request with `position_ms` 75000, and the host gets `showOk`.

## Gotchas

- Each journey signs in, and the callback port 43821 is fixed. Two runs of this feature, or one run of it and one of `spotify-sign-in`, cannot go at the same time.
- The panel saves the key only when it has a playlist, a song for `One song`, and each start time that it shows is valid. After an error, a press still plays the last saved choice.
- The panel asks for the playlists and the playback devices after each sign-in status and after each pick of `Device`. Spotify reports only the devices with an open Spotify app.
- The dropdown `Playlist` has the first 100 playlists of the account. It has no collaborative playlist, because the sign-in does not ask for that scope.
- The dropdown `Playlist` is empty until the volunteer picks a playlist for the first time.
- The dropdown `Track` has the songs of the first 100 entries of the playlist. It is empty after a pick of another playlist, until the volunteer picks a song.
- The panel checks `Start time` against the end of the song at each change of a field. It cannot check a song that is not in the list.
- The panel asks for the sign-in when the last Spotify status has no sign-in for the picked device.
- A device that Spotify reports with no id is not in the dropdown, because a request cannot name it.
- The client reads each 404 of a play request as `no-active-device`. A track that is not in the playlist, or a playback device that is gone, gives the same reason.
- The panel shows a start time of `0:00` as an empty field when it opens again.
- The pick is really random. About 1 run of `random-song` in 3300 plays no song 2 in twenty presses, and fails.
- A press reads the first 100 entries of the playlist. The panel and the press skip a podcast episode and a local file.
- The panel loads the songs again when it opens. With no sign-in it lists no song, but the key keeps the saved song and the start times.
- The key keeps the start time of a removed song. The song gets it back when it returns to the playlist.
- Spotify gives no songs for a playlist that Spotify owns. The panel then shows an error line below `Song`.

### Unverified until a test in the real Stream Deck app

- The app shows the action `Play at Timestamp` in the list, with its icon.
- The key shows the OK mark and the alert on the hardware.

### Unverified until a church-booth smoke test

- A press starts the track at the start time with a real Premium account and a real playback device, on Brian's Mac and on the booth PC.
- A press plays a random song of a real playlist of the church account, at the start time of that song.
- `Playlist` shows the real playlists of the church account, and a present key keeps its playlist and its song.
- Whether Spotify returns an unavailable song in the list, and what a press on that song does.
- Whether `device_id` wakes an idle Spotify app.
- The real error of Spotify for an account without Premium.
