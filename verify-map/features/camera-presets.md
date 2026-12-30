# Camera presets

Two actions control the presets of a PTZOptics camera. `Camera: Go to Preset` moves the camera to a preset on a press. `Camera: Save Preset` saves the position of the camera as a preset, and only when the volunteer holds the key for one second.

## Sub-features

- `recall` moves the camera to the preset and shows the OK mark.
- `recall-stopped-camera` shows an alert when the camera is off.
- `save` saves the position one time after a hold of one second.
- `save-short-press` saves nothing on a short press and shows an alert.
- `invalid-preset` shows an error line for a preset that no camera has, and keeps the saved preset.
- `recall-multi-action` moves the camera to the preset on a press of a Multi Action.

## How to get to it (user POV)

- Drag the action `Camera: Go to Preset` or `Camera: Save Preset` to a key. The panel of the key opens.
- Add the camera in the Devices part of the panel, with the type `PTZOptics camera`. Then pick `Device` and type `Preset`.
- Press the key of `Camera: Go to Preset`. Hold the key of `Camera: Save Preset` until the OK mark shows.

## Driving it with bun run verify

Preconditions: `bun run verify -- doctor` passes. Run `bun run verify -- camera-presets` for the whole feature, or one command below for one journey.

- **Recall.** Add the camera, pick it, type preset 5, and press the key. Run `bun run verify -- camera-presets/recall`. The fake gets the one packet `8101043f0205ff` and is at preset 5. The host gets `showOk`.
- **Recall with a stopped camera.** Stop the camera, then press the key. Run `bun run verify -- camera-presets/recall-stopped-camera`. The host gets `showAlert` and no `showOk`.
- **Save.** Move the camera, then hold the key for one second. Run `bun run verify -- camera-presets/save`. The fake gets the one packet `8101043f0105ff` while the key is down, and preset 5 holds the position. The host gets `showOk`. The release sends nothing more.
- **Short press of Camera: Save Preset.** Press the key and release it at once. Run `bun run verify -- camera-presets/save-short-press`. The host gets `showAlert`. The fake gets no packet and saves no preset.
- **Invalid preset.** Type preset 90, then 5.5. Run `bun run verify -- camera-presets/invalid-preset`. The panel shows one error line, and the host gets no `setSettings`. The panel shows preset 5 when it opens again.
- **Recall in a Multi Action.** Put `Camera: Go to Preset` in a Multi Action, type preset 5, and press the Multi Action. Run `bun run verify -- camera-presets/recall-multi-action`. The fake gets the one packet `8101043f0205ff` and is at preset 5. The host gets `showOk`.

## Gotchas

- The panel saves the preset when the volunteer leaves the field or presses Enter, not on each digit.
- The panel saves the device only together with a valid preset. A device with an empty preset shows the error line.
- `Camera: Save Preset` does not work in a Multi Action, because a Multi Action cannot hold a key. The key shows an alert and saves nothing.
- A camera key sends nothing when it appears. The step `Launch` waits for the plugin to ask for the global settings.
- The reason of each alert is in `plugin-logs/`.

### Unverified until a test in the real Stream Deck app

- The app shows `Camera: Go to Preset` and `Camera: Save Preset` in the list, with their icons.
- The key shows the OK mark and the alert on the hardware, and the OK mark shows while the key is still down.
- The app sends `keyUp` at the real release of the key, and not before it.
- The panel saves a preset when the volunteer types it and then selects another key at once.

### Unverified until a church-booth smoke test

- The firmware of each real camera accepts the recall packet and the save packet on its TCP port.
- The real camera moves to the preset, and a saved preset holds the position after a power cycle.
- The booth network carries the packets, and the reply arrives before the time limit of 2 s.
