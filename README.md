# av-pilot

av-pilot is an Elgato Stream Deck plugin for the audio and video booth of Cornerstone Presbyterian Church. Its keys control a Behringer X32 mixer, a PTZOptics camera, OBS, and Spotify. In the Stream Deck app, the plugin has the name `AV Pilot`.

## Install

You need Stream Deck app 7.1 or later, on macOS 12 or later, or on Windows 10 or later.

1. Open the [releases page](https://github.com/cornerstone-pc/av-pilot/releases).
2. Choose the newest normal release. If there is none, choose the newest pre-release.
3. Download the file `com.cornerstone-pc.av-pilot.streamDeckPlugin`.
4. Open the file. The Stream Deck app installs the plugin.
5. Quit the Stream Deck app, then start it again. Do this before you use a settings panel for the first time.

## Devices

Add each device one time. All keys share the devices.

1. Drag an action of `AV Pilot` to a key. The settings panel of the key opens.
2. Go to `Devices` at the end of the panel.
3. Fill the form `Add a device`.
4. Choose `Save`. If the plugin rejects the device, the form shows the reason.

| `Type` | Fields | Default `Port` |
| --- | --- | --- |
| `X32 mixer` | `Name`, `Host`, `Port` | 10023 |
| `PTZOptics camera` | `Name`, `Host`, `Port`, `Protocol` | 5678 |
| `OBS` | `Name`, `Host`, `Port`, `Password` | 4455 |
| `Spotify` | `Name`, `Client ID` | None |

- Give each device a different `Name`.
- Type only the address in `Host`, for example `192.0.2.10`. Do not type `http://`.
- Connect the PC and the X32 to the same network.
- Keep `Protocol` on `visca-tcp`. The plugin supports no other protocol.
- For OBS, turn on the server in OBS: `Tools`, then `WebSocket Server Settings`. Use the port and the password from there.
- The Stream Deck settings hold the OBS password in plain text. Do not use a password that you use for a different service.

### Test connection

Choose `Test connection` next to a mixer, a camera, or OBS. The line below the device shows `Testing…`, then one of these results:

| Result | What to do |
| --- | --- |
| `Connected to 192.0.2.10 port 10023` | Nothing. The device answers. The line can also show the model or the OBS version. |
| `No answer from ...` | Check the address, the cable, the power, and the network. |
| `... refused the connection on port ...` | Check the VISCA TCP port of the camera. |
| `OBS refused the password.` | Copy the password from OBS again. |
| `No OBS WebSocket server at ...` | Start OBS, and turn on the WebSocket server. |

### Spotify

Spotify has no `Test connection`. It has `Sign in`.

1. Create an app in the [Spotify Dashboard](https://developer.spotify.com/dashboard).
2. Add the redirect URI `http://127.0.0.1:43821/callback` to the app.
3. Copy the client ID of the app.
4. Add a device with the type `Spotify` and this client ID.
5. Choose `Sign in` next to the device.
6. Approve in the browser within 5 minutes. The panel then shows `Signed in on ...` and the end date.

The sign-in ends after 180 days. The panel shows a warning in the last 14 days. Choose `Sign out`, then `Sign in`.

If you change the name or the client ID of the device, you must sign in again.

## Actions

| Action | What it does |
| --- | --- |
| `Group Mute` | Mutes, unmutes, or toggles one mute group of the X32, and shows its live state. |
| `Channel Mute` | Mutes, unmutes, or toggles one channel, aux input, bus, or Main LR, and shows its live state. |
| `Fade Fader` | Fades one channel, aux input, bus, or Main LR to a level in a set time. |
| `Raw OSC` | Sends one OSC message to the X32. The OK mark does not prove that the X32 got it. |
| `Recorder` | Starts, stops, or toggles the USB recorder of the X32, and shows the elapsed time. |
| `Play at Timestamp` | Plays one song, or a random song, of a Spotify playlist from a start time. |
| `Play or Pause` | Plays, pauses, or toggles Spotify. |
| `Camera: Go to Preset` | Moves the camera to a saved preset. |
| `Camera: Save Preset` | Saves the camera position as a preset. Hold the key for one second. It does not work in a Multi Action. |
| `Stream View` | Shows an OBS scene. It can move the camera to a preset first, behind a cover scene. |
| `Mic State` | Sets the six mute groups of the X32 in one press. |
| `One Speaker` | Turns a switch on or off for a service with one mic for the presider and the preacher. |

## A state key

A state key sets the room for one part of the service. It is a Multi Action of the Stream Deck app. This example is a key for the sermon. The names and the numbers are examples.

Do not test a key during a service. It changes the live sound and the live stream.

1. Drag a `Multi Action` to a key.
2. Add `Stream View`. Pick `OBS`, `Scene`, `Camera`, and `Cover scene`. Type `Preset`.
3. Add `Mic State`. Pick `Device`. Pick `Unmute` for `Group 3`, the preacher. Pick `Mute` for the other five groups.
4. Add `Play or Pause`. Pick `Device`. Pick `Pause` in `Mode`.
5. Press the key. Check the stream, the mixer, and the music.

- **Set each row of `Mic State`.** Pick `Mute` or `Unmute` in each row of a state key. A key repairs only what it sets, and `No change` leaves a wrong group wrong.
- **The steps do not wait for the camera.** The later steps run while the cover scene of `Stream View` still shows.

### One Speaker

Use this key when the presider and the preacher share one mic. `Group not in use` starts at 2, and `Group in use` starts at 3.
While the switch is on, the key is white. A `Mic State` step that unmutes the group not in use then mutes it, and unmutes the group in use instead.
The switch itself changes no mic. It applies at the next press of a `Mic State` key.
It has no effect on `Group Mute` and `Channel Mute`. Press the key again to turn the switch off.

## When a key shows the alert

Read the newest file in the folder `logs`. This folder is inside the installed folder `com.cornerstone-pc.av-pilot.sdPlugin`.

- On macOS, look in `~/Library/Application Support/com.elgato.StreamDeck/Plugins/`.
- On Windows, look in the plugin folder of the Stream Deck app.

Find the last error in the file. Then find its reason in this table:

| Reason in the log | Cause | Fix |
| --- | --- | --- |
| `invalid-settings` | The key has no complete settings. | Open the panel, and fill each field. Correct each field that shows an error. |
| `unknown-device` | The device of the key does not exist, or it has a different name now. | Pick the device again in the panel of the key. |
| `timeout` | The device does not answer. | Check the power and the network. Then choose `Test connection`. |
| `connection-failed` | The plugin cannot connect to the camera or to OBS. | Choose `Test connection`, and do what the line says. |
| `wrong-password` | OBS refuses the password. | Choose `Edit` next to OBS, and type the password again. |
| `unknown-scene` | OBS has no scene with this name. | Pick the scene again in the panel of `Stream View`. |
| `wrong-state` | A mute group does not have the state that `Mic State` set. | Press the key again. Then check the mixer. |
| `no-usb-stick` | The X32 has no mounted USB stick. | Put a USB stick in the X32. |
| `released-early` | You released `Camera: Save Preset` too early. | Hold the key until the OK mark shows. |
| `same-group` | `One Speaker` has the same group in both rows. | Pick two different groups. |
| `not-signed-in`, `sign-in-ended` | Spotify has no valid sign-in. | Choose `Sign in` next to the Spotify device. |
| `no-active-device` | Spotify has no active player, or the song is not in the playlist. | Open the Spotify app, and start a song one time. Then check the song of the key. |
| `PREMIUM_REQUIRED` | The Spotify account has no Premium. | Sign in with a Premium account. |

After an alert, some steps of the key can be complete. Check the room before you press the key again.

## Release

Each merge to `main` replaces the canary. The link to the canary does not change: [download the canary](https://github.com/cornerstone-pc/av-pilot/releases/download/canary/com.cornerstone-pc.av-pilot.streamDeckPlugin).

To publish a different release:

1. Open the Actions tab on GitHub.
2. Choose the workflow `Release`.
3. Choose `Run workflow` and keep the branch `main`.
4. Choose the kind: `alpha`, `beta`, or `official`.

The workflow finds the next tag, builds the plugin, and publishes the release. `X.Y.Z` is the version in `package.json`:

| Source | Release | Manifest version |
| --- | --- | --- |
| Merge to `main` | Canary pre-release | `X.Y.Z`, then 1000 plus the run number: `0.1.0.1057` |
| Kind `alpha` | Pre-release `vX.Y.Z-alpha.N` | `X.Y.Z.N` |
| Kind `beta` | Pre-release `vX.Y.Z-beta.N` | `X.Y.Z.N` |
| Kind `official` | Normal release `vX.Y.Z` | `X.Y.Z.0` |

The canary number starts at 1000 so it never equals an alpha or beta number.

Alpha and beta share one counter: the beta after `v0.1.0-alpha.2` is `v0.1.0-beta.3`.

After an official release, a PR must raise the version in `package.json`. The workflow rejects each kind until then.

You can also push a tag in one of these three forms. The tag then sets the version.

## Development

- `bun install` installs the dependencies.
- `bun run check` runs the lint, the type check, the format check, and the tests.
- `bun run build` builds the plugin and validates it.
- `bun run verify -- list` lists the features and the journeys that you can verify.

Read [the verification map](verify-map/features/README.md) before you change a feature.
