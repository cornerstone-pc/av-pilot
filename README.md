# av-pilot
Custom Elgato Stream Deck plugin for Cornerstone Presbyterian Church AV (PTZOptics, Behringer X32, Spotify)

## Spotify

1. Create an app in the [Spotify Dashboard](https://developer.spotify.com/dashboard).
2. Add the redirect URI `http://127.0.0.1:43821/callback` to the app.
3. Copy the client ID of the app.
4. Add a Spotify device with this client ID in the Devices part of the settings panel, and choose `Sign in`.

## Release

Each merge to `main` replaces the canary. The link to the canary does not change: [download the canary](https://github.com/cornerstone-pc/av-pilot/releases/download/canary/com.cornerstone-pc.av-pilot.streamDeckPlugin).

To publish a different release, push a tag. The table shows the three tag forms and the manifest version of each release:

| Source | Release | Manifest version |
| --- | --- | --- |
| Merge to `main` | Canary pre-release | `X.Y.Z` of `package.json`, then the run number: `0.1.0.57` |
| Tag `vX.Y.Z-alpha.N` | Pre-release | `X.Y.Z.N` |
| Tag `vX.Y.Z-beta.N` | Pre-release | `X.Y.Z.N` |
| Tag `vX.Y.Z` | Normal release | `X.Y.Z.0` |
