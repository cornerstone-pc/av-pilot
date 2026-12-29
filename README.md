# av-pilot
Custom Elgato Stream Deck plugin for Cornerstone Presbyterian Church AV (PTZOptics, Behringer X32, Spotify)

## Spotify

1. Create an app in the [Spotify Dashboard](https://developer.spotify.com/dashboard).
2. Add the redirect URI `http://127.0.0.1:43821/callback` to the app.
3. Copy the client ID of the app.
4. Add a Spotify device with this client ID in the Devices part of the settings panel, and choose `Sign in`.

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
