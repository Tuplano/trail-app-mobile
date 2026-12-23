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

There is no SVG master file in the repository. The only vector source is the traced path in the component.

| File | What it is |
| --- | --- |
| [icon.png](../assets/images/icon.png) | 1024 px, opaque. Mark on `#0D120D`. |
| [android-icon-foreground.png](../assets/images/android-icon-foreground.png) | 1024 px, transparent. The mark for the Android adaptive icon. |
| [android-icon-background.png](../assets/images/android-icon-background.png) | 1024 px, solid `#0D120D`. |
| [android-icon-monochrome.png](../assets/images/android-icon-monochrome.png) | 1024 px, white on transparent, for themed icons. The sun merges with the mountains. |
| [splash-icon.png](../assets/images/splash-icon.png) | 1024 px, transparent. [app.json](../app.json) shows it 120 wide on `#0D120D`. |

The lower corners of the adaptive foreground reach a little past Android's 66% safe circle. Check the icon under the launcher masks.

## Colors

Moss for actions, a warm sun above the trail. The tokens are in [tokens.ts](../src/theme/tokens.ts). Dark is the default. Settings also offers Light and System. From reading the configuration, not checked on a device: [app.json](../app.json) sets `userInterfaceStyle` to `dark`, which Android applies as night mode, so System may always show dark.

| Token | Dark | Light | Role |
| --- | --- | --- | --- |
| `bg` | `#0D120D` | `#F5F7EF` | Screen background |
| `bgDeep` | `#080C08` | `#E8EFDF` | Defined, not used yet |
| `sheet` | `#161E15` | `#FBFDF7` | Record panel, comments sheet, headers |
| `surface` | `#192217` | `#FFFFFF` | Cards and fields |
| `raised` | `#243020` | `#FFFFFF` | Map chips, badge banner, medals |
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
| `sun` | `#FFB455` | `#CA710F` | The sun in the mark |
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

### Medals

Rank colors are the same in both themes. Each has a tone for the edge and icon and a deep shade for the face.

| Rank | Tone | Deep |
| --- | --- | --- |
| Bronze | `#C38B5F` | `#2E1F15` |
| Silver | `#C7CCD2` | `#24272B` |
| Gold | `#D9B65C` | `#2E2612` |
| Platinum | `#A8C6CF` | `#1B282C` |
| Diamond | `#86CFE0` | `#112A32` |
| Master | `#B296DE` | `#241C37` |
| Grandmaster | `#E0877B` | `#331A17` |
| Legendary | `#E9A45C` | `#332012` |
| Mythic | `#E6CF8F` | `#251D38` |

## Type

| Family | Weights | Where |
| --- | --- | --- |
| Baloo 2 | 600, 700, 800 | Wordmark, screen titles, headings and the hike screen's numbers |
| Inter | 400, 500, 600 | Body, labels, buttons, the recording clock and live numbers |
| JetBrains Mono | 400, 500 | Point count, version line, XP and progress figures, small kickers |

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
- "Nearby is coming soon"

What they share:

- A button says what it does: "Start hike", "Save hike", "Download".
- A problem says what was kept and what happens next.
- "Signal" is the everyday word for a connection.
- Visibility choices are "Public", "Followers" and "Only me".

"Final stats from the server" and "track points" come from the design and read as technical, see [F20](FIXES.md#f20-old-names-and-wording).

## Identifiers kept

These keep older names on purpose.

| Identifier | Value | Where |
| --- | --- | --- |
| Expo slug | `trail-app-mobile` | [app.json](../app.json) |
| URL scheme | `trailappmobile` | [app.json](../app.json) |
| Android package | `com.tuplano546.trailappmobile` | [app.json](../app.json) |
| Database | `trail.db` | [database.ts](../src/db/database.ts) |
| Location task | `trail-hike-location` | [location-task.ts](../src/tracking/location-task.ts) |
| Google Cloud project | "Trailing" | [google.ts](../src/config/google.ts) |
| Repository | `trail-app-mobile` | GitHub |

The Android package cannot change after the first upload to Google Play, so decide before then. Changing the package installs a separate app, and changing `trail.db` opens an empty database. Either would leave existing installs' data behind.
