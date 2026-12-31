# Device setup form

The Devices part of the settings panel adds, edits, and removes the X32 mixer, the PTZOptics cameras, the Spotify device, and OBS. The feature `spotify-sign-in` proves the Spotify device. The plugin checks each save, and the form shows the reason when the plugin rejects it.

## Sub-features

- `add` adds an X32, and the plugin connects to it.
- `add-camera` adds a PTZOptics camera with the default port.
- `bad-host` rejects a host that starts with `http://`, then saves the corrected host.
- `duplicate-name` rejects a second device with the same name.
- `edit` changes the name and the port of a device, and `Cancel` leaves the form.
- `stale-name` uses the only X32 for a key that has the old name of the X32, until a second X32 exists.
- `remove` removes a device, and its key shows an alert.
- `test-connection` tests the saved address of a mixer and of a camera, and shows the result below the device.
- `add-obs` adds an OBS device with a password, then changes its name and keeps the password.
- `edit-keeps-obs` changes an X32, and the OBS device keeps its password.
- `test-connection-obs` tests OBS with the correct password, with a wrong password, and with OBS stopped.

## How to get to it (user POV)

- Select a key with the action `Group Mute`. The Devices part is at the end of the panel.
- Fill the form `Add a device` and choose `Save`.
- Choose `Edit` or `Remove` next to a device in the list.
- Choose `Test connection` next to a mixer, a camera, or an OBS device in the list.

## Driving it with bun run verify

Preconditions: `bun run verify -- doctor` passes. Run `bun run verify -- device-form` for the whole feature, or one command below for one journey.

- **Add.** Fill the name, the host, and the port of an X32, and choose `Save`. Run `bun run verify -- device-form/add`. The list and the `Device` dropdown show it, the host holds it in the global settings, and the fake gets `/xremote`.
- **Add a camera.** Choose the type `PTZOptics camera`, fill the name and the host, and choose `Save`. Run `bun run verify -- device-form/add-camera`. The list shows port 5678 and `visca-tcp`. The `Device` dropdown does not offer the camera.
- **Bad host.** Save the host `http://127.0.0.1`. Run `bun run verify -- device-form/bad-host`. The form shows `Check the host: ...` and keeps the name. The plugin saves nothing. The corrected host then saves.
- **Duplicate name.** Save a second X32 with the name of the first one. Run `bun run verify -- device-form/duplicate-name`. The form shows `Each device name must be unique`, and the list keeps one device.
- **Edit.** Choose `Edit`, then `Cancel`. Choose `Edit` again, and change the name and the port. Run `bun run verify -- device-form/edit`. A key press then sends its packet to the second fake, and none to the first one.
- **Stale name.** Set up a key, then change the name of its X32 and open the panel again. Press the key. Unmute the group at the console. Then add a second X32 and press the key. Run `bun run verify -- device-form/stale-name`. The `Device` dropdown shows only the changed name. The press mutes the group, and the key follows the console. With the second X32, the dropdown shows `Main X32 (no device profile)`, and the press gives `showAlert` and no write.
- **Remove.** Choose `Remove`, then press the key of that device. Run `bun run verify -- device-form/remove`. The list and the global settings are empty. The host gets `showAlert`, and the fake gets no packet.
- **Test connection.** Choose `Test connection` for an X32, a camera, and an X32 at a dead port. Run `bun run verify -- device-form/test-connection`. The first two lines show `Connected to ...`, and the third shows `Testing…`, then `No answer from ...`. The X32 gets no write, and the camera gets only a power inquiry.
- **Add OBS.** Choose the type `OBS`, fill the name, the host, and the password, and choose `Save`. Then change the name. Run `bun run verify -- device-form/add-obs`. The password field has the type `password`. The list shows port 4455 and no password. The host holds the password in the global settings after each save.
- **Edit keeps OBS.** Add an X32 and an OBS device, then change the name and the port of the X32. Run `bun run verify -- device-form/edit-keeps-obs`. The host still holds the OBS device with its password.
- **Test OBS.** Choose `Test connection` for an OBS device. Save a wrong password and test again. Stop OBS and test again. Run `bun run verify -- device-form/test-connection-obs`. The line shows `Connected to ...: OBS 30.2.2.`, then `OBS refused the password. ...`, then `No OBS WebSocket server at ...`. OBS gets no request, and the log of the plugin holds no password.

## Gotchas

- After a change of the name, a key keeps the old name. The key uses the only device of its kind. With two or more devices of the kind, the volunteer must pick the device again.
- The plugin connects to a camera only on a press of a key or of `Test connection`, so `add-camera` proves the save only. The feature `camera-presets` proves the connection.
- The global settings hold the OBS password in plain text, so `host-messages.jsonl` shows the password of the fake.

### Unverified until a test in the real Stream Deck app

- The settings panel of the app shows the form in full, with a usable size and scroll.
- The app keeps the devices after a restart.
- The app sends the global settings to an open panel after the plugin changes them.
- `Test connection` signs in to a real OBS with a password, and shows its version.

### Unverified until a church-booth smoke test

- The address and the port of the real X32 and of each real camera work in the form.
- The plugin connects to the real X32 after the save, with no restart.
- `Test connection` shows `Connected to ...` for the real X32 and for each real camera, and the camera does not move.
- The booth PC reaches the church OBS, and `Test connection` shows `Connected to ...` with its version.
- The WebSocket server of the church OBS is on, and its port and password work in the form.
