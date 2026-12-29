# Device setup form

The Devices part of the settings panel adds, edits, and removes the X32 mixer, the PTZOptics cameras, and the Spotify device. The feature `spotify-sign-in` proves the Spotify device. The plugin checks each save, and the form shows the reason when the plugin rejects it.

## Sub-features

- `add` adds an X32, and the plugin connects to it.
- `add-camera` adds a PTZOptics camera with the default port.
- `bad-host` rejects a host that starts with `http://`, then saves the corrected host.
- `duplicate-name` rejects a second device with the same name.
- `edit` changes the name and the port of a device, and `Cancel` leaves the form.
- `remove` removes a device, and its key shows an alert.
- `test-connection` tests the saved address of a mixer and of a camera, and shows the result below the device.

## How to get to it (user POV)

- Select a key with the action `Set Mute Group`. The Devices part is at the end of the panel.
- Fill the form `Add a device` and choose `Save`.
- Choose `Edit` or `Remove` next to a device in the list.
- Choose `Test connection` next to a mixer or a camera in the list.

## Driving it with bun run verify

Preconditions: `bun run verify -- doctor` passes. Run `bun run verify -- device-form` for the whole feature, or one command below for one journey.

- **Add.** Fill the name, the host, and the port of an X32, and choose `Save`. Run `bun run verify -- device-form/add`. The list and the `Device` dropdown show it, the host holds it in the global settings, and the fake gets `/xremote`.
- **Add a camera.** Choose the type `PTZOptics camera`, fill the name and the host, and choose `Save`. Run `bun run verify -- device-form/add-camera`. The list shows port 5678 and `visca-tcp`. The `Device` dropdown does not offer the camera.
- **Bad host.** Save the host `http://127.0.0.1`. Run `bun run verify -- device-form/bad-host`. The form shows `Check the host: ...` and keeps the name. The plugin saves nothing. The corrected host then saves.
- **Duplicate name.** Save a second X32 with the name of the first one. Run `bun run verify -- device-form/duplicate-name`. The form shows `Each device name must be unique`, and the list keeps one device.
- **Edit.** Choose `Edit`, then `Cancel`. Choose `Edit` again, and change the name and the port. Run `bun run verify -- device-form/edit`. A key press then sends its packet to the second fake, and none to the first one.
- **Remove.** Choose `Remove`, then press the key of that device. Run `bun run verify -- device-form/remove`. The list and the global settings are empty. The host gets `showAlert`, and the fake gets no packet.
- **Test connection.** Choose `Test connection` for an X32, a camera, and an X32 at a dead port. Run `bun run verify -- device-form/test-connection`. The first two lines show `Connected to ...`, and the third shows `Testing…`, then `No answer from ...`. The X32 gets no write, and the camera gets only a power inquiry.

## Gotchas

- After a change of the name, a key keeps the old name. The volunteer must pick the device again.
- The plugin connects to a camera only on a press of a key or of `Test connection`, so `add-camera` proves the save only. The feature `camera-presets` proves the connection.

### Unverified until a test in the real Stream Deck app

- The settings panel of the app shows the form in full, with a usable size and scroll.
- The app keeps the devices after a restart.
- The app sends the global settings to an open panel after the plugin changes them.

### Unverified until a church-booth smoke test

- The address and the port of the real X32 and of each real camera work in the form.
- The plugin connects to the real X32 after the save, with no restart.
- `Test connection` shows `Connected to ...` for the real X32 and for each real camera, and the camera does not move.
