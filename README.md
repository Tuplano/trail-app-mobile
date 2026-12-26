<p align="center">
  <img src="assets/images/icon.png" width="112" alt="Bakas icon: green mountains with a trail cut through them and an orange sun, on a dark background">
</p>

<h1 align="center">Bakas</h1>

<p align="center">A hike tracker for iPhone and Android that records without signal and uploads later.</p>

<p align="center">
  <a href="https://github.com/Tuplano/trail-app-mobile/actions/workflows/ci.yml"><img src="https://github.com/Tuplano/trail-app-mobile/actions/workflows/ci.yml/badge.svg" alt="CI status"></a>
</p>

<p align="center">
  <img src="docs/images/recording.png" width="30%" alt="Recording a hike: the route on a dark map, GPS accuracy, 491 points, 1 hour 23 minutes, 5.37 km, 523 m of climb, pace and a Pause button">
  <img src="docs/images/hike-details.png" width="30%" alt="A hike called Sunrise ridge walk: route map, 8.37 km, 2 hours 7 minutes moving, 524 m elevation gain, pace, elevation chart, XP earned and a badge">
  <img src="docs/images/history.png" width="30%" alt="History: a list of hikes with distance, time and climb, an Import button and Synced labels">
</p>

<p align="center">
  <img src="docs/images/feed.png" width="30%" alt="Feed: the Following and Nearby tabs with shared hikes from other people, with likes and comments">
  <img src="docs/images/profile.png" width="30%" alt="Profile: level 9, hiking totals, ranks, badges, offline maps and privacy zones">
  <img src="docs/images/achievements.png" width="30%" alt="Achievements: the level card, ranks for distance, climb, hikes, consistency and exploring, and badges">
</p>

<p align="center"><sub>Screenshots use sample data. The hike, profile and achievements ones are older than the stamps and still show badges and ranks.</sub></p>

*Bakas* is Filipino for a trace, track or footprint.

## What it does

- Records a hike in the background, with a live map, distance, climb and pace. You can pause, resume, finish, name and save it.
- Switches the Record map between flat and real 3D mountains, with your line and how high you are, and finds places on it. 3D and search need signal.
- Saves to the phone first. Signal is needed to sign in the first time, not to record.
- Uploads when the phone is back online, then shows the server's final distance, moving time and climb.
- Keeps a history with a route map, an elevation chart and the XP each hike earned.
- Plays a hike back in 30 seconds: a dot walks the route over 3D mountains while distance, height and climb count up. Works for your own hikes and the ones people share with you.
- Imports and exports GPX files.
- Deletes a hike with its post, or only the post, also without signal. The server is told once the phone is online.
- Renames a hike and changes who can see it after sharing, also without signal.
- Downloads map areas for use without signal.
- Shares a hike with photos and a caption, as Public, Followers or Only me. Follow people, like and comment.
- Hides your route inside privacy zones from other people.
- Awards levels and stamps. Each stamp carries the shape of the trail walked for it, and walking and climbing add up to places and heights on a line.
- Signs in with email or Google, and resets a forgotten password with a code sent by email. Offers km or miles, and a dark or light theme or the phone's own.

## How it keeps a hike safe

| Rule | Code | Tests |
| --- | --- | --- |
| GPS fixes and recorder steps are saved to SQLite before the screen shows them. | [save-locations.ts](src/tracking/save-locations.ts), [recorder-store.ts](src/tracking/recorder-store.ts) | [save-locations.test.ts](src/tracking/__tests__/save-locations.test.ts), [recorder-store.test.ts](src/tracking/__tests__/recorder-store.test.ts) |
| A saved point stays saved when other database work, such as a hike download, fails. | [take-turns.ts](src/db/take-turns.ts) | [take-turns.test.ts](src/db/__tests__/take-turns.test.ts) |
| A hike cut off by a crash or a closed app is picked up on the next launch. | [restore-recording.ts](src/tracking/restore-recording.ts) | [restore-recording.test.ts](src/tracking/__tests__/restore-recording.test.ts) |
| An interrupted upload continues from what the server has, without gaps or duplicates. | [upload-hike.ts](src/sync/upload-hike.ts) | [upload-hike.test.ts](src/sync/__tests__/upload-hike.test.ts), [offline-upload.test.ts](src/sync/__tests__/offline-upload.test.ts) |
| A failed upload is tried again, waiting longer each time, up to an hour. | [retry.ts](src/sync/retry.ts), [process-outbox.ts](src/sync/process-outbox.ts) | [retry.test.ts](src/sync/__tests__/retry.test.ts), [process-outbox.test.ts](src/sync/__tests__/process-outbox.test.ts) |
| A deleted hike does not come back, and its deletion is tried until the server confirms it. | [hike-deletions.ts](src/db/hike-deletions.ts), [upload-hike-delete.ts](src/sync/upload-hike-delete.ts) | [delete-hike.test.ts](src/sync/__tests__/delete-hike.test.ts) |
| Hiding or renaming a hike, or deleting its post, is tried until the server confirms it, also when done during an upload. | [hike-edits.ts](src/db/hike-edits.ts), [post-deletions.ts](src/db/post-deletions.ts), [upload-hike-edit.ts](src/sync/upload-hike-edit.ts), [upload-post-delete.ts](src/sync/upload-post-delete.ts) | [undo-share.test.ts](src/sync/__tests__/undo-share.test.ts) |
| The phone and the server count distance and climb by the same rules. | [tracking/geo](src/tracking/geo/), [sync-geo.js](scripts/sync-geo.js) | [hike-stats.test.ts](src/tracking/__tests__/hike-stats.test.ts) |

The tests run the app's own database code and migrations on Node's SQLite, not on a phone. They do not cover the screens. The last rule's comparison with the API is skipped in [CI](.github/workflows/ci.yml), which has no copy of the API.

## Tech stack

| Part | Used |
| --- | --- |
| App | Expo SDK 58, React Native 0.88, React 19.3 with the React Compiler, TypeScript 6.0 |
| Navigation | Expo Router 58 |
| Recording | expo-location and expo-task-manager 58 |
| Storage | expo-sqlite 58, expo-secure-store 58 |
| Maps | MapLibre React Native 11.5 with OpenFreeMap tiles. The 3D replay and 3D map are MapLibre GL JS 6 in a web view, with Terrain Tiles from AWS |
| State and data | Zustand 5, TanStack Query 5, openapi-fetch 0.17 |
| Errors | Sentry React Native 8.28, only with a DSN set |
| Tests | Jest 30 |
| Backend | A NestJS API with Postgres and PostGIS, in a separate private repository |

## Run it

You need Node and the API on port 3000, plus an Expo account and Apple Developer membership for an iPhone, or the Android SDK with an emulator or phone. Expo Go will not work, because the app has native modules.

```bash
npm ci
npx eas-cli@latest build --platform ios --profile development   # iPhone
npx expo run:android                                            # Android
npm start                                                       # afterwards
```

A build is needed the first time and after adding a native library. See [how the app works](docs/APP.md#run-a-local-copy) for the API and environment settings, and [build for an iPhone](docs/APP.md#build-for-an-iphone) for the steps.

## Checks

```bash
npm run typecheck
npm run lint
npm test
npm run sync:geo -- --check   # needs the API repository beside this one
```

## Project structure

```text
src/
  app/          screens (Expo Router)
  features/     screen parts, hooks and API calls, one folder per feature
  tracking/     recording, including the background GPS task
  sync/         uploads, retries and downloads
  db/           SQLite tables, migrations and queries
  api/          API client and generated types
  components/   shared UI and the tab bar
  theme/        colors, type and radii
  config/       API address, maps, credits, website links, Sentry
site/           website: home, privacy policy and support
```

To find where to change something, see [code layout](docs/APP.md#code-layout).

## Docs

- [How the app works](docs/APP.md)
- [Brand and interface](docs/BRAND.md)
- [Fixes and verification](docs/FIXES.md)
- [Roadmap](docs/ROADMAP.md)

## Status

Version 1.0.0, not released.

- iPhone comes first, Android second. The `development` build runs on an iPhone, but a real hike has not been recorded on it yet, see [F14](docs/FIXES.md#f14-ios).
- There is no public API host yet, so the app only works where it can reach a developer's copy of the API.
- No real email is sent yet. The API needs a mail service first, see [password reset](docs/FIXES.md#f07-password-reset).
- Recording has not been proven on a long real hike.
- No P0 finding is open in code any more, but all five still need a check on a phone: [deleting a Google-only account](docs/FIXES.md#f01-google-account-deletion), [uploads after an account switch](docs/FIXES.md#f02-uploads-after-an-account-switch), [a late token refresh](docs/FIXES.md#f03-late-token-refresh), [points rolled back](docs/FIXES.md#f04-points-rolled-back) and [an unsaved hike shown to the next account](docs/FIXES.md#f23-unsaved-hike-shown-to-the-next-account).
- The name has not been through a trademark or store review.
- It was called Trail App, then Trailing, until December 2026.

## License

[LICENSE](LICENSE) holds the MIT text that came with the Expo project template, including the template's copyright notice for 650 Industries (Expo). It has not been changed to name this app's author.

The dark map style is a changed copy of OpenFreeMap's, forked from OpenMapTiles Dark Matter, and keeps [its own license](src/config/openfreemap-dark.LICENSE.md).
