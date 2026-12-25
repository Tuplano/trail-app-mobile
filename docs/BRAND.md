[Bakas](README.md) / Brand and interface

# Bakas brand and interface

This records what the code uses now. Nothing here was checked on a device in this review.

## Name

The app is called **Bakas**, Filipino for a trace, track or footprint. It is what a hike leaves behind.

It was called Trail App, then Trailing, until December 2026. No name, trademark or store review has been done. Do one before publishing.

Bakas sits next to two sibling apps, Gastos and Hulugan, which also use plain Filipino names. Bakas does not share their Archivo type or their palette.

## The mark

The mark is mountains with a trail cut through them, and a sun. It is drawn by [bakas-logo.tsx](../src/components/ui/bakas-logo.tsx).

- A tall peak on the right, a lower one beside it and small shoulders at both ends, with softened corners.
- The trail winds up from the base. It is a hole in the mountains, so the background always shows through it.
- A sun sits in the saddle between the two main peaks, partly hidden.
- The sun uses the `sun` color and the mountains use `accentHi`.

[brand-mark.tsx](../src/components/ui/brand-mark.tsx) puts the mark beside the wordmark "Bakas" in Baloo 2 on the sign-in, sign-up and password reset screens.

## Files

The vector source of the mark is the traced path in the component. The website's SVG files are copies of it.

| File | What it is |
| --- | --- |
| [icon.png](../assets/images/icon.png) | 1024 px, opaque. Mark on `#0D120D`. |
| [mark.svg](../site/mark.svg) and [icon.svg](../site/icon.svg) | The mark and the browser icon of the website. Change them with the component. |
| [android-icon-foreground.png](../assets/images/android-icon-foreground.png) | 1024 px, transparent. The mark for the Android adaptive icon. |
| [android-icon-background.png](../assets/images/android-icon-background.png) | 1024 px, solid `#0D120D`. |
| [android-icon-monochrome.png](../assets/images/android-icon-monochrome.png) | 1024 px, white on transparent, for themed icons. The sun merges with the mountains. |
| [splash-icon.png](../assets/images/splash-icon.png) | 1024 px, transparent. [app.json](../app.json) shows it 120 wide on `#0D120D`. |

The lower corners of the adaptive foreground reach a little past Android's 66% safe circle. Check the icon under the launcher masks.

## Colors

Moss for actions, a warm sun above the trail. The tokens are in [tokens.ts](../src/theme/tokens.ts). Dark is the default. Settings also offers Light and System. [app.json](../app.json) sets `userInterfaceStyle` to `automatic`, so System can follow the phone. On an iPhone the keyboard, alerts, tab bar and back buttons follow the theme picked. On Android, system pieces such as alerts follow the phone instead. Not checked on a device.

| Token | Dark | Light | Role |
| --- | --- | --- | --- |
| `bg` | `#0D120D` | `#F5F7EF` | Screen background |
| `bgDeep` | `#080C08` | `#E8EFDF` | Behind full-screen photos, which always use the dark one |
| `sheet` | `#161E15` | `#FBFDF7` | Record panel, comments sheet, headers |
| `surface` | `#192217` | `#FFFFFF` | Cards and fields |
| `raised` | `#243020` | `#FFFFFF` | Map chips, unlock banner |
| `text` | `#F4F7EC` | `#131C10` | Main text |
| `text2` | `#DFE8D7` | `#313F2B` | Secondary text |
| `muted` | `#BECBB6` | `#475640` | Explanations |
| `muted2` | `#AEBDA5` | `#52614B` | Dates and labels |
| `muted3` | `#A2B199` | `#596951` | Small details |
| `faint` | `#95A58B` | `#606F59` | Placeholders and the quietest text |
| `line` | `#42503B` | `#CEDAC5` | Outlines |
| `line2` | `#303D2C` | `#E0E8DA` | Card borders |
| `line3` | `#65775B` | `#8B9C81` | Sheet handle, stronger outlines |
| `accent` | `#A0C374` | `#506F30` | Primary buttons and progress |
| `accentHi` | `#BADB90` | `#405F23` | Mountains, icons, links, the track line |
| `accentText` | `#CCE9A7` | `#324F19` | Text on tints, selected items |
| `accentPressed` | `#87AC60` | `#38561E` | Pressed primary button |
| `onAccent` | `#101B0C` | `#FAFFF2` | Text on `accent` |
| `sun` | `#FFB455` | `#CA710F` | The sun in the mark, the level title |
| `inkMoss`, `inkSun`, `inkBone` | see [Stamps](#stamps) | see [Stamps](#stamps) | Stamp ink |
| `tint` | `#2B3C20` | `#E6F0D9` | Selected chips, initials, upload strip |
| `tint2` | `#374D28` | `#D6E8C2` | Follow button |
| `accentDim` | `#708D52` | `#879F6A` | Privacy zone map |
| `hover` | `#222D1E` | `#EEF4E6` | Pressed rows |
| `hover2` | `#141B11` | `#E8EFDF` | Pressed secondary button |
| `stripe1`, `stripe2` | `#151D12`, `#10170E` | `#E9EFE2`, `#F1F5EB` | Striped placeholders |
| `err` | `#FF9985` | `#AA3727` | Errors and deletion |
| `errBg` | `#41221D` | `#FCEAE3` | Error background |
| `success`, `warning`, `info` | `#75D7AE`, `#FFD17C`, `#95CAE7` | `#116A4E`, `#805300`, `#256187` | Defined, not used yet |
| `glass` | `rgba(8,12,8,0.85)` | `rgba(245,247,239,0.9)` | Chips over a map |
| `glow` | `rgba(160,195,116,0.22)` | `rgba(80,111,48,0.18)` | Glow around primary buttons |
| `knob` | `#F4F7EC` | `#FFFFFF` | Toggle knob |
| `scrim` | `rgba(8,12,8,0.6)` | `rgba(8,12,8,0.5)` | Dim behind sheets |

### Contrast

WCAG 2 contrast ratios, computed from the token values on 22 December 2026. Normal text needs 4.5 and graphics need 3.

| Pair | Dark | Light |
| --- | --- | --- |
| `text` on `bg` | 17.45 | 16.18 |
| `text` on `surface` | 15.10 | 17.48 |
| `text2` on `surface` | 12.99 | 11.19 |
| `muted` on `bg` | 11.18 | 7.27 |
| `muted2` on `surface` | 8.28 | 6.62 |
| `muted3` on `bg` | 8.37 | 5.45 |
| `faint` on `bg` | 7.24 | 4.96 |
| `faint` on `surface` | 6.26 | 5.36 |
| `accentHi` on `bg` | 12.28 | 6.75 |
| `accentText` on `tint` | 8.92 | 7.86 |
| `onAccent` on `accent` | 8.91 | 5.65 |
| `onAccent` on `accentPressed` | 6.84 | 8.20 |
| `err` on `bg` | 9.15 | 5.92 |
| `err` on `errBg` | 6.90 | 5.48 |
| `sun` on `bg` (graphic) | 10.74 | 3.30 |
| `line` on `bg` (outline) | 2.20 | 1.34 |

The text pairs listed pass in both themes. `line` is well under 3, so do not let an outline be the only sign that something can be tapped. Faded and disabled states were not measured.

### Stamps

What a hiker earns is a stamp: the outline of its kind, the shape of the route that earned it, its name and the date. They replaced the hexagon medals and rank colors. The Claude Design file still shows the old hexagons.

The drawing is in [stamp.tsx](../src/features/achievements/stamp.tsx) and the shapes in [stamp-shapes.ts](../src/features/achievements/stamp-shapes.ts).

| Kind | Shape | Ink |
| --- | --- | --- |
| Peak | Double ring, the name curved over the top and the date underneath | `inkMoss` |
| Sunrise | Arch with rays | `inkSun` |
| After dark | Scalloped edge, filled with ink, drawn in the background color | `inkMoss` |
| Distance in one hike | Double rectangle | `inkBone` |
| Climb in one hike | Gable, like a hut or a summit marker | `inkSun` |
| Altitude | Double oval | `inkBone` |
| Weeks in a row | Perforated postage stamp | `inkMoss` |
| Stop on a track (a place name) | Ticket with scooped corners | `inkSun` |

| Token | Dark | Light |
| --- | --- | --- |
| `inkMoss` | `#B5D68A` | `#47661F` |
| `inkSun` | `#FFB455` | `#94530A` |
| `inkBone` | `#DFE8D7` | `#4A4A38` |

On `bg` and `surface` every ink is at least 5.5 to 1 in both themes.

- The route starts at a ring and ends at a dot. A peak has a triangle instead, at the point furthest from the start, because most climbs come back down the same way. It is a shape only: no coordinates, place or scale, and only the hiker sees it. Without a route (the hike is deleted or had none) a simple mountain stands in.
- Each stamp leans 3 to 6 degrees, fixed by its code, as if pressed by hand.
- Not earned: a dashed outline in `line3` with the name and what is left ("best 16.8 km", "2,954 m").
- Small stamps show the outline and route only, with thicker lines. That is below 90 px for an earned one and below 80 px for one not earned, which has only its words to say.
- Long names shrink or wrap ([stamp-text.ts](../src/features/achievements/stamp-text.ts)). Curved words are placed letter by letter.
- Every peak reached gives a peak stamp. The ten famous ones also show dashed until earned. Peak names can be very long, so a stamp drops a "(...)" at the end, writes "Mt.", or ends with "…" to stay readable. The sheet and screen readers keep the whole name.
- The achievements screen shows the 12 newest earned stamps, and "Show more" adds 12 at a time. The heading counts the earned ones ("14 earned").
- A stamp's words do not follow the system font size, so the stamps themselves get bigger at large sizes.

The ten footprints under the level title are the way through that level: each one is a tenth, and it fills only once walked in full.

Track stops are places and heights a hiker can picture: straight-line distance from Rizal Park (Km 0) from Cubao to Everest Base Camp, and climb from Taal to low orbit. Level titles are Filipino, from Baguhan to Alamat.

### Map

The dark map is our own copy of OpenFreeMap's "dark" style, made clearer: a green-black ground, blue water, darker green woods, pale roads and place names, and sand-coloured dashed trails that stand apart from the green track. These are a map's own colors, so they live in [dark-map.ts](../src/config/dark-map.ts), not in the theme. The light map is OpenFreeMap's "liberty", unchanged.

### Hike replay

The replay is dark in both themes, like its map, and always uses the dark tokens. The Claude Design file does not have it.

- The route ahead is `text` at 60%, the part walked is `sun`, 6 px wide, and the dot is a light circle with a `sun` ring.
- Land goes from forest green at sea level to bare rock at 820 m, and stretches for higher hikes. These colors, the sky and the light are a map's own, so they live in [replay-map.ts](../src/config/replay-map.ts), not in the theme.
- Numbers are JetBrains Mono, so they do not jump while counting.
- "Play hike" is an accent pill with a play icon. The whole picture under it is the button.

## Type

| Family | Weights | Where |
| --- | --- | --- |
| Baloo 2 | 600, 700, 800 | Wordmark, screen titles, headings and the hike screen's numbers |
| Inter | 400, 500, 600 | Body, labels, buttons, the recording clock and live numbers |
| JetBrains Mono | 400, 500 | Point count, version line, XP and progress figures, the replay's numbers, small kickers |

The shared [Text](../src/components/ui/text.tsx) component holds the sizes: display 32, title 28, heading 21, subheading 16, body 15, small 13, label 12 and mono 11. Some screens set their own size on top.

## Shape

The radius tokens are input 8, card 14 and pill 26. Primary buttons are pills with a soft glow. The record buttons are taller, with radius 29. Several screens still use their own values, such as 10 or 12.

Icons come from Phosphor. The bottom tabs use the system's own icons.

## Voice

Plain words, sentence case, and say what happens to the hiker's data. Real strings from the app:

- "Record every trail, even without signal."
- "No signal. Saved on this phone; it uploads by itself once you are back online."
- "The server didn't accept it · still saved on this phone"
- "Local estimate · final stats arrive after sync"
- "You've walked as far as Sagada"
- "92 km until you’ve walked from Manila to Sagada"

What they share:

- A button says what it does: "Start hike", "Save hike", "Download".
- A problem says what was kept and what happens next.
- "Signal" is the everyday word for a connection.
- Visibility choices are "Public", "Followers" and "Only me".

"Final stats from the server" and "track points" come from the design and read as technical, see [F20](FIXES.md#f20-old-names-and-wording).

## Identifiers kept

The URL scheme and the app's IDs carry the name Bakas. The others keep older names on purpose.

| Identifier | Value | Where |
| --- | --- | --- |
| Expo slug | `trail-app-mobile` | [app.json](../app.json) |
| URL scheme | `bakas` | [app.json](../app.json) |
| iOS bundle ID | `com.tuplano.bakas` | [app.json](../app.json) |
| Android package | `com.tuplano.bakas` | [app.json](../app.json) |
| Database | `trail.db` | [database.ts](../src/db/database.ts) |
| Location task | `trail-hike-location` | [location-task.ts](../src/tracking/location-task.ts) |
| Google Cloud project | "Trailing" | [google.ts](../src/config/google.ts) |
| Repository | `trail-app-mobile` | GitHub |

The iOS bundle ID cannot change after the first upload to App Store Connect, and the Android package cannot change after the first upload to Google Play. Changing either installs a separate app, and changing `trail.db` opens an empty database. Either would leave existing installs' data behind.
