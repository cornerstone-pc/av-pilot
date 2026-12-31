# Spotify sign-in

The Devices part of the settings panel signs a Spotify device in and out. The plugin keeps the tokens, and the panel shows the date of the sign-in and the date when it ends.

## Sub-features

- `sign-in` adds a Spotify device, signs it in through the browser, and shows both dates.
- `wrong-state` shows an error for a callback with a wrong `state`, and stores nothing.
- `device-save` keeps the tokens when the volunteer saves another device.
- `sign-out` removes the tokens.
- `restart` shows the sign-in after a restart of the plugin.
- `ends-soon` shows a warning when 14 days or fewer are left.
- `unknown-request` sends a panel request that the plugin does not know, and gets no reply.

## How to get to it (user POV)

- Create the church app in the Spotify Dashboard. Give it the redirect URI `http://127.0.0.1:43821/callback`.
- Select a key of the plugin. The Devices part is at the end of the panel.
- Choose the type `Spotify`, type the name and the client ID of the app, and choose `Save`.
- Choose `Sign in` next to the device, and approve in the browser. `Sign out` then takes the place of the button.

## Driving it with bun run verify

Preconditions: `bun run verify -- doctor` passes. Run `bun run verify -- spotify-sign-in` for the whole feature, or one command below for one journey.

- **Sign in.** Add the device, choose `Sign in`, and approve. Run `bun run verify -- spotify-sign-in/sign-in`. The host gets `openUrl` with the authorize URL of the fake. The global settings hold the tokens under `spotifyTokens`, and the panel shows `Signed in` with both dates. The callback port refuses a connection before and after the sign-in.
- **Wrong state.** Choose `Sign in`, then send a callback with the state `wrong`. Run `bun run verify -- spotify-sign-in/wrong-state`. The callback gets the status 400, and the panel shows the error. The settings hold no tokens, and the fake gets no request.
- **Device save.** Sign in, then add an X32. Run `bun run verify -- spotify-sign-in/device-save`. The settings hold the same tokens, and the panel shows `Signed in`.
- **Sign out.** Sign in, then choose `Sign out`. Run `bun run verify -- spotify-sign-in/sign-out`. The panel shows `Not signed in`, and `spotifyTokens` is empty.
- **Restart.** Sign in, start the plugin again, and open the panel. Run `bun run verify -- spotify-sign-in/restart`. The panel shows `Signed in`.
- **Ends soon.** Sign in, then open the panel 165 days and 166 days later. Run `bun run verify -- spotify-sign-in/ends-soon`. Only the second panel shows `The sign-in ends soon`.
- **Unknown request.** Sign in with the panel of a `Play at Timestamp` key, and pick the device. The host then sends a request with the event `readSomethingNew`. Run `bun run verify -- spotify-sign-in/unknown-request`. The panel gets no message, the global settings do not change, and the fake gets no request. The log of the plugin has one warning.

## Gotchas

- The callback port 43821 is fixed, because Spotify compares the redirect URI. Two runs of this feature cannot go at the same time.
- The journey does the part of the browser: it sends a GET to the URL of `openUrl` and follows the redirect. The fake approves at once and shows no approval page.
- For `ends-soon`, only the clock of the browser of the panel is 165 or 166 days ahead. The sign-in date and the plugin clock are real. The test `describeSignIn` covers the exact limits.
- A callback with a wrong `state` does not stop the sign-in. The right callback still works after it.
- The listener stops after 5 minutes with no callback. The test `stops the listener at the time limit` covers this with a short limit.
- For `unknown-request`, the host sends the request in the place of the panel. No panel of this build sends a request that the plugin does not know.
- A change of the name or of the client ID of the device removes its tokens. The volunteer must sign in again.
- The tokens are part of the global settings, so the Stream Deck app sends them to the panel. The status message holds no token, and the panel shows none.

### Unverified until a test in the real Stream Deck app

- `Sign in` opens the default browser.
- The app sends the global settings to an open panel after the plugin changes them.
- The app keeps the tokens after a restart.

### Unverified until a church-booth smoke test

- One real sign-in with the church account works on the booth PC, on Windows.
- The firewall of the booth PC permits the loopback listener on port 43821.
- The Spotify Dashboard accepts the redirect URI `http://127.0.0.1:43821/callback`.
