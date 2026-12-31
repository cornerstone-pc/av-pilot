# Icons

The SVG files in this folder are the sources of the plugin images.
The PNG files in `com.cornerstone-pc.av-pilot.sdPlugin/imgs/` are renders of these SVG files.
Both folders have the same layout.

## Palette

- Black: `#0B0B0C`
- White: `#FFFFFF`
- Grey: `#8A8D93`
- Red: `#E01E2B`

A full red key means muted or recording.
A live or idle key has no red.
Live and idle are the states of the mute and recorder actions.
A key with one image can have a small red detail.
A white key means that a switch is on.

## PNG sizes

| PNG file | 1x | @2x |
| --- | --- | --- |
| `actions/<action>/icon.png` | 20 x 20 | 40 x 40 |
| `actions/<action>/` key and state images | 72 x 72 | 144 x 144 |
| `category.png` | 28 x 28 | 56 x 56 |
| `plugin.png` | 256 x 256 | 512 x 512 |
