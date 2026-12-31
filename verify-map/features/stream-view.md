# Stream View

A key sets the OBS scene and the camera shot in one step. When the camera must move, OBS shows the cover scene, the camera goes to the preset, and OBS shows the scene when the camera stops. `Max cover time (s)` is the longest that it waits. When the camera is at the preset, or the key has no preset, OBS shows the scene at once. The key shows the OK mark after the last scene, and an alert when a step fails. The plugin log gives the reason.

## Sub-features

- `move` shows the cover scene, moves the camera, and shows the scene at the max cover time when the position of the camera never changes.
- `short-move` shows the scene soon after a move of 500 ms, long before the max cover time.
- `long-move` keeps the cover scene until the end of a move of 2 seconds.
- `upper-limit` shows the scene at the max cover time when the camera gives no signal.
- `early-completion` ignores a Completion that comes at once, and waits for the max cover time.
- `log-line` writes the cause of the move end and the time of each signal to the plugin log.
- `same-preset` shows only the scene on a second press, and sends nothing to the camera.
- `no-preset` shows only the scene for a key with no camera.
- `after-recall-preset` shows only the scene when a `Camera: Go to Preset` key moved the camera to the preset before.
- `latest-press-wins` drops the rest of an earlier press for the same OBS.
- `double-press` keeps the first move for a second press with the same preset inside the cover time, when the position of the camera never changes.
- `second-press` sends no second recall inside a move of 2 seconds, and shows the scene when that move ends.
- `obs-stopped` moves the camera and shows an alert when OBS is off.
- `camera-stopped` shows the scene with no wait, and an alert, when the camera is off.
- `scene-list` lists the scenes of OBS, shows the errors of the panel, and keeps a saved scene that OBS no longer has.
- `stale-names` uses the only OBS and the only camera for a key that has their old names.
- `multi-action` does the same as `move` on a press of a Multi Action.

## How to get to it (user POV)

- Drag the action `Stream View` to a key or to a Multi Action. The panel of the key opens.
- Add OBS in the Devices part, with its port and its password. Add the camera in the same part.
- Pick `OBS`. The panel then lists the scenes of OBS in `Scene` and in `Cover scene`.
- Pick `Scene`. For a shot with a camera, pick `Camera` and type `Preset`.
- Pick `Cover scene`, for example a black scene. Type `Max cover time (s)`, from 0 to 10.
- Press the key on the Stream Deck.

## Driving it with bun run verify

Preconditions: `bun run verify -- doctor` passes. Run `bun run verify -- stream-view` for the whole feature, or one command below for one journey.

- **Move.** Pick the scene `preach`, the camera, preset 3, the cover scene `black`, and 1 second. Press the key. Run `bun run verify -- stream-view/move`. OBS shows `black`, then the camera gets `8101043f0203ff`, then OBS shows `preach` about 1 second later. The host gets `showOk` after that. The fake camera of this journey is at the preset at once, so the max cover time ends the wait.
- **Short move.** Pick the same fields with 3 seconds. The fake camera moves for 500 ms. Press the key. Run `bun run verify -- stream-view/short-move`. OBS shows `black`, the camera gets `8101043f0203ff`, and OBS shows `preach` before 1.5 seconds. The host gets `showOk`.
- **Long move.** Use the same key. The fake camera moves for 2 seconds. Run `bun run verify -- stream-view/long-move`. OBS shows `preach` after 2 seconds and before 3 seconds.
- **Upper limit.** Use the key of `move`. The fake camera sends no Completion and no position. Run `bun run verify -- stream-view/upper-limit`. OBS shows `preach` about 1 second after the packet. The host gets `showOk`, and the log shows the cause `limit`.
- **Early Completion.** Use the key of `move`. The fake camera sends Completion at once and no position. Run `bun run verify -- stream-view/early-completion`. OBS does not show `preach` before 1 second. The log shows the cause `limit` and the time of the Completion.
- **Log line.** Use the key of `short-move`. The fake camera moves for 800 ms. Run `bun run verify -- stream-view/log-line`. The log holds one line `Camera move ended` with the camera, the preset, the cause `completion`, `ackMs`, `completionMs`, `firstPositionChangeMs`, and `endMs`.
- **Same preset.** Press the key of `move` a second time. Run `bun run verify -- stream-view/same-preset`. OBS shows only `preach`. The camera gets no packet.
- **No preset.** Pick the scene `outro` and leave `Camera` on `No camera`. Run `bun run verify -- stream-view/no-preset`. OBS shows only `outro`, and the camera gets no packet.
- **After Camera: Go to Preset.** Press a `Camera: Go to Preset` key with preset 3. Replace the key with a `Stream View` key with preset 3, and press it. Run `bun run verify -- stream-view/after-recall-preset`. The plugin process stays the same. OBS shows only `preach`, and the camera gets no second packet.
- **Latest press wins.** Press the key with preset 1 and a max cover time of 3 seconds. The fake camera moves for 2.5 seconds. Inside that move, change the key to preset 3 and the scene `preach`, and press it. Run `bun run verify -- stream-view/latest-press-wins`. The last scene is `preach`. The scene `praise` of the first press never shows, and the host gets one `showOk`.
- **Double press.** Press the key of `move` two times, 300 ms apart. Run `bun run verify -- stream-view/double-press`. OBS shows `black` one time, and the camera gets one packet. OBS shows `preach` about 1 second after the first press. The host gets one `showOk`.
- **Second press.** Use the key of `long-move`, and press it a second time after 1 second. Run `bun run verify -- stream-view/second-press`. The camera gets one recall packet. OBS shows `preach` after 2 seconds and before 3 seconds, one time. The host gets one `showOk`.
- **OBS stopped.** Stop OBS, then press the key. Run `bun run verify -- stream-view/obs-stopped`. The camera gets `8101043f0203ff` in less than 1 second. The host gets `showAlert`, and the log shows `connection-failed`.
- **Camera stopped.** Stop the camera, then press the key. Run `bun run verify -- stream-view/camera-stopped`. OBS shows `black`, then `preach` less than 500 ms later. The host gets `showAlert`, and the log shows `ECONNREFUSED`.
- **Scene list.** Pick OBS. Save a wrong password for OBS, then the correct one. Type preset 90 and max cover time 11. Rename a scene in OBS and open the panel again. Then stop OBS and open the panel again. Run `bun run verify -- stream-view/scene-list`. The panel lists the scenes of the fake, the line under `Max cover time (s)`, and the two error lines. The saved scene shows as `preach (not in OBS)`. With OBS stopped, the panel shows the cause and keeps the saved scenes.
- **Stale names.** Set up the key of `move`, then change the names of OBS and the camera. Open the panel again, press the key, and change the max cover time. Run `bun run verify -- stream-view/stale-names`. The panel shows the changed names and lists the scenes. The proof of the press is the same as for `move`. The key then holds the changed names.
- **Multi Action.** Put the action in a Multi Action, with the fields of `move`, and press the Multi Action. Run `bun run verify -- stream-view/multi-action`. The proof is the same as for `move`.

## Gotchas

- The plugin does not see a camera move by hand or by the remote control. The next press with the recorded preset does not move the camera.
- The record of the last preset is only in memory. The first press after a restart of the plugin uses the cover scene.
- `Camera: Go to Preset`, `Camera: Save Preset`, and `Stream View` share the record. A failed camera command, or a change of the host or the port of the camera, clears it.
- A Multi Action does not wait for this action. The later steps run while the cover scene shows.
- A press with the same camera and preset inside the move waits for the end of that move. A `Camera: Go to Preset` key does not wait for the end of a move, so a press of `Stream View` right after it shows the scene at once.
- A move ends at the Completion of the camera, at a stopped position, or at the max cover time. The first of the three ends the wait. A Completion in the first 500 ms does not count.
- The plugin reads the position each 200 ms, so the scene comes up to about 400 ms after the camera stops.
- The log has no line of a move for a key with `No cover scene` or for a camera that refuses the recall. A signal that did not come before the end shows as `null`.
- The plugin waits for the cover scene 300 ms at most before it moves the camera. An OBS that never answers delays the alert, not the camera.
- When OBS shows the cover scene and then refuses the scene, the stream stays on the cover scene and the key shows the alert. This occurs after someone renames a scene in OBS.
- The panel saves the key only when `OBS`, `Scene`, and each typed field are valid. A camera needs a preset.
- The harness has one key. `after-recall-preset` replaces the key, and `latest-press-wins` changes the settings of the key between the two presses.

### Unverified until a test in the real Stream Deck app

- The app shows the action `Stream View` in the list, with its icon.
- The key shows the OK mark and the alert on the hardware.
- A press of a second key inside the cover time of the first key drops the rest of the first press.
- A Multi Action runs its later steps while the cover scene shows.
- A real OBS changes its program scene, and the panel lists its scenes.

### Unverified until a church-booth smoke test

- The real scene names of the church OBS are in the list of the panel.
- The real camera sends Completion at the end of a move, or its position is live in a move. The line `Camera move ended` of the plugin log shows both.
- The cover of a short move is shorter than the cover of a long move, and no camera move shows on the stream after the cover.
- The max cover time covers the longest move of the real camera.
- The look of the cut to black and back on the real stream.
- The booth PC reaches the church OBS and the real camera, and both answer before the time limit of 2 s.
