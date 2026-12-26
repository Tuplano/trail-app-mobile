[Bakas](README.md) / Application

# How Bakas works

Bakas is a hike tracker. The phone records the route and saves it locally first, then uploads it to its own API when it can. The API works out the final numbers and runs the feed, follows and achievements.

## Run a local copy

You need:

- Node and npm. [CI](../.github/workflows/ci.yml) uses Node 24. The database tests use Node's built-in `node:sqlite`.
- For an iPhone, an [Expo](https://expo.dev) account and a paid Apple Developer membership, see [build for an iPhone](#build-for-an-iphone). For Android, the Android SDK and an emulator or a phone.
- The `trail-app-api` backend on port 3000. It is a separate repository and is not public.

The app has native modules, so it does not run in Expo Go. It needs a development build.

1. Start the API. From its own files: `docker compose up -d`, copy `.env.example` to `.env` and set `JWT_SECRET`, then `npm run db:migrate` and `npm run start:dev`.
2. In this repository, run `npm ci`.
3. Make a development build: [with EAS for an iPhone](#build-for-an-iphone), or `npx expo run:android` for Android. Do this the first time and after adding a library with native code.
4. After that, `npm start` is enough to open the installed app.

Before changing code, read the [versioned Expo documentation](https://docs.expo.dev/versions/v58.0.0/) as [AGENTS.md](../AGENTS.md) requires.

| Command | Purpose |
| --- | --- |
| `npm start` | Start the development server for the installed build. |
| `npm run android` | Build the Android development app and open it on an emulator or phone. |
| `npm run ios` | Build for iOS on a Mac with Xcode. Without one, use [EAS](#build-for-an-iphone). |
| `npm run lint` | Run ESLint. |
| `npm run typecheck` | Type-check the project. |
| `npm test` | Run the Jest tests. No device needed. |
| `npm run gen:api` | Regenerate [schema.d.ts](../src/api/schema.d.ts) from the API running on this computer. |
| `npm run sync:geo` | Copy the shared distance rules from the API. Add `-- --check` to only compare. |
| `npm run sync:map-worker` | Copy part of MapLibre GL JS into the app as text, for the 3D replay. Run it after updating `maplibre-gl`; a test fails until you do. |
| `npx expo-doctor` | Check packages and configuration. |

### Settings from the environment

Put these in `.env.local`, which Git ignores. See [.env.example](../.env.example), [env.ts](../src/config/env.ts) and [sentry.ts](../src/config/sentry.ts).

| Variable | What it does |
| --- | --- |
| `EXPO_PUBLIC_APP_ENV` | `development` (default), `staging` or `production`. |
| `EXPO_PUBLIC_API_URL` | The API address without `/api/v1`. In development the app uses the development server's host on port 3000 when this is unset. Required otherwise. |
| `EXPO_PUBLIC_SENTRY_DSN` | Turns on error reports. Unset by default. It is not listed in `.env.example`. |
| `TRAIL_API_DIR` | Where `sync:geo` looks for the API, if it is not beside this repository. |

Google sign-in also needs two things outside this repository: the API must accept the web client ID in [google.ts](../src/config/google.ts), and Google Cloud must know the package name and signing key of your Android build. On an iPhone, [google.ts](../src/config/google.ts) also holds the iOS client ID for the bundle ID, and [app.json](../app.json) the same ID reversed. Photo uploads need a storage address the phone can reach, see `S3_PUBLIC_ENDPOINT` in the API's `.env.example`. A password reset code arrives by email only if the API has `MAIL_PROVIDER=smtp`, `SMTP_URL` and `MAIL_FROM` set. Without them, read the code in the API's log.

[eas.json](../eas.json) has `development`, `simulator`, `preview` and `production` build profiles.

### Build for an iPhone

EAS builds in the cloud, so no Mac is needed. Installing on an iPhone needs a paid Apple Developer membership. The `development` build runs on an iPhone. For what is still untested, see [F14](FIXES.md#f14-ios).

1. Register the phone once: `npx eas-cli@latest device:create`, then open the link it gives on the iPhone.
2. Build: `npx eas-cli@latest build --platform ios --profile development`. Sign in with your Apple account when asked.
3. Install the build on the iPhone from the link or QR code it ends with.
4. On the iPhone, turn on Settings > Privacy & Security > Developer Mode and restart when asked.
5. Run `npx expo start` with the phone and the computer on the same Wi-Fi, and open the app. Allow it to find devices on the local network.

The `simulator` profile (`--profile simulator` in step 2) needs no membership, but its build runs only in the iOS Simulator, which needs a Mac.

## Where to go

The four tabs are Record, History, Feed and Profile.

| Screen | What it does |
| --- | --- |
| [Sign in](../src/app/sign-in.tsx) and [sign up](../src/app/sign-up.tsx) | Email and password, or Google. |
| [Forgot password](../src/app/forgot-password.tsx) and [new password](../src/app/reset-password.tsx) | Get a 6-digit code by email, then choose a new password with it. |
| [Record](../src/app/%28app%29/record.tsx) | Start, pause, finish and save a hike, with a live map and numbers. The map switches between 2D and 3D and can search for a place. See [see the mountains around you](#see-the-mountains-around-you). |
| [History](../src/app/%28app%29/%28history%29/index.tsx) | Finished hikes on this phone with their upload state. Import a GPX file. |
| [Hike](../src/app/%28app%29/%28history%29/hikes/%5Bid%5D.tsx) | Route, numbers, elevation chart, XP earned, share, GPX export, edit, and delete the post or the hike. Tap the map to play the hike. |
| [Replay](../src/app/replay/%5BhikeId%5D.tsx) | A hike played back in 30 seconds over 3D mountains, or on a simple map. See [replay a hike](#replay-a-hike). |
| [New post](../src/app/new-post/%5BhikeId%5D.tsx) | Photos, caption and who can see it. |
| [Feed](../src/app/%28app%29/feed.tsx) | Posts from you and people you follow, likes and comments. Tap a post's route picture to play the hike. Delete your own posts and comments, and any comment under your post. Report or block from the "⋯" on someone else's post or comment. Tap a photo to see it full screen; an iPhone can pinch to zoom. |
| [Find people](../src/app/search.tsx), [their profile](../src/app/users/%5Bid%5D/index.tsx), [followers](../src/app/users/%5Bid%5D/followers.tsx), [following](../src/app/users/%5Bid%5D/following.tsx) | Search, follow and browse. Report or block someone from their profile. |
| [Profile](../src/app/%28app%29/%28profile%29/profile.tsx) and [edit profile](../src/app/%28app%29/%28profile%29/edit-profile.tsx) | Level, totals, newest stamps, name and username. |
| [Achievements](../src/app/%28app%29/%28profile%29/achievements/index.tsx) and [one track](../src/app/%28app%29/%28profile%29/achievements/%5Btrack%5D.tsx) | Level, stamps, how far you have come in distance and climb, counts and recent unlocks. One track lists its stops. |
| [Offline maps](../src/app/%28app%29/%28profile%29/offline-maps.tsx) and [new region](../src/app/%28app%29/%28profile%29/offline-map-new.tsx) | Download map areas and delete them. |
| [Privacy zones](../src/app/privacy-zones.tsx) | Circles where your route is hidden from others. |
| [Settings](../src/app/%28app%29/%28profile%29/settings.tsx) and [delete account](../src/app/%28app%29/%28profile%29/delete-account.tsx) | Units, theme, photos on Wi-Fi, battery, Google, sign out, deletion. Links to the website's privacy policy and support page. |
| [Blocked people](../src/app/%28app%29/%28profile%29/blocked-people.tsx) | Who you blocked, and unblocking them. |
| [Map and data credits](../src/app/%28app%29/%28profile%29/map-credits.tsx) | Who the maps, mountain names and heights come from. The text is in [credits.ts](../src/config/credits.ts). |

## Follow one hike

Take a made-up hike called "Sunrise ridge walk".

1. **Start.** Record needs location set to precise and allowed all the time. Until then a card takes the place of the Start button. [The recorder](../src/tracking/recorder-store.ts) creates the hike in SQLite, with an ID made on the phone, then starts GPS. If GPS does not start, the hike is removed. Before that, Record shows how accurate the GPS is, and says "Waiting for good GPS" until a [live fix within 20 m](../src/features/record/gps-fix.ts) arrives. That is only advice: Start works anyway.
2. **GPS.** A [background task](../src/tracking/location-task.ts) named `trail-hike-location` receives fixes, after 5 meters of movement. It asks for the phone's best accuracy: on an iPhone that is sharper than "within 10 m", for somewhat more battery, and on Android it makes no difference. On Android they come at most one every 5 seconds, and a foreground service shows "Recording your hike". On an iPhone recording goes on with the screen locked, but stops if the app is swiped away, and Record says so. The barometer, if the phone has one, is read alongside.
3. **Save first.** [saveLocations](../src/tracking/save-locations.ts) drops fixes from before the start and ones no newer than the last, and appends the rest to `track_points`, with the positions as the GPS gave them, and the phone's own speed and heading if it knows them.
4. **Live numbers.** The same batch [smooths the positions](../src/tracking/smooth-track.ts), so GPS wobble doesn't draw a zigzag or add distance. Where the phone knows its speed and heading, those help to tell a wobble from a turn. A heading that doesn't match the way the positions went is ignored. The app then [recomputes the numbers](../src/tracking/hike-stats.ts) from all of them, stores them on the hike and only then updates the screen. On the map the dot sits on the end of the smoothed line and [glides](../src/features/record/glide.ts) to each new place, with the camera, and the line grows along with it. If the line stops growing while the phone moves on, the dot shows the phone's own position. With less motion asked for on the phone, the dot jumps.
5. **Rides.** After each batch the app [checks the last two minutes](../src/tracking/watch-for-ride.ts). Faster than 15 km/h on average looks like a vehicle: Record shows a card with "Finish hike" and "Keep recording", and with the app in the background the phone shows one notification, if those are allowed. Once per ride, and never again in that hike after "Keep recording".
6. **Pause and resume.** Pause stops GPS. The elapsed clock keeps counting pauses. Distance and moving time come from the points, so the way between Pause and Resume is counted as a straight line, see [F25](FIXES.md#f25-rides-in-the-middle-and-pauses).
7. **Finish.** [finishHike](../src/tracking/finish-hike.ts) saves the smoothed positions over the raw ones, once, together with the final numbers and the status. From here on the map, export, replay and upload read the same points. GPS stops and the panel asks for a name. If the [start or end looks like a ride](../src/tracking/vehicle.ts), it asks whether to leave that out, and the map and numbers show the result at once. Without a choice everything is kept. "Save hike" [deletes the part left out](../src/tracking/save-hike.ts), if you chose that, and queues the hike in the outbox. A ride between two walks can't be left out, and the panel says so. "Discard" asks first, then deletes the hike in the same way as [deleting a saved hike](#delete-a-hike). If the app closes before either, the hike is queued without a name when the app opens again.
8. **Upload.** [uploadHike](../src/sync/upload-hike.ts) creates the hike on the server under the same ID, asks how far the server already got, sends the rest 500 points at a time and then tells it to finish. If the server lists missing ranges, those are sent and finish is repeated. Every step is safe to repeat.
9. **Processing.** The API runs the same rules on the points, using a height map where it covers the hike, and works out XP and stamps. Each new peak reached gives a stamp of its own, which only you see.
10. **Final numbers.** The app [asks for them](../src/sync/server-stats.ts), saves distance, moving time and climb over its own estimate, and the hike screen says "Final stats from the server". The elevation chart still comes from the phone's points, see [F18](FIXES.md#f18-elevation-chart-and-stats).
11. **Share.** New post takes up to four photos, a caption and Public, Followers or Only me. Followers is preselected. The [post is saved and queued](../src/db/posts.ts) on the phone first. It [uploads](../src/sync/upload-post.ts) after its hike, and its photos wait for Wi-Fi unless you turn that off. Followers need no approval, so "Followers" means anyone who follows you.

If the app is closed or crashes while recording, [restore](../src/tracking/restore-recording.ts) picks the newest unfinished hike back up on the next launch. If GPS cannot restart, the hike is paused and the screen says how to fix access.

A hike can also come from a [GPX file](../src/features/gpx/import-gpx.ts): up to 10 MB, with times on its points, and not overlapping a hike you already have. A hike can be [exported as GPX](../src/features/gpx/export-gpx.ts) before it uploads. The export holds the whole route, including parts inside privacy zones.

### Delete a hike

"Delete hike" on the hike screen asks once, then removes the hike, its points, its post and their files from the phone, also without signal. What waited to upload for it leaves the outbox. The deletion is [saved and queued](../src/db/hike-deletions.ts) in the same step, and the server hears of it in the next sync run. Until then others may still see a shared hike. XP and stamps are worked out again by the server a little later. The server hides the hike at once and erases it after 30 days, except for an empty record. This is covered by tests but not checked on a phone, see [F05](FIXES.md#f05-deleting-a-hike) for that and for two known limits.

### Take a share back

"Edit hike" on the hike screen changes its name and who can see it. "Only me" hides its post from everyone else too. "Delete post", there or behind the "⋯" on your own post in the feed, removes the post with its photos, likes and comments. The hike stays in History and becomes "Only me", if it is on this phone. It can be shared again, and New post then asks again who can see it.

Both work without signal. The [edit](../src/db/hike-edits.ts) or the [deletion](../src/db/post-deletions.ts) is saved and queued in one step, and until the server hears of it others may still see the hike as it was. An edit waits for its hike's upload, and a new post waits until the old one is deleted. Deleting a comment needs signal. This is covered by tests but not checked on a phone, see [F06](FIXES.md#f06-undoing-a-share) for that and for the known limits.

### Report or block someone

The "⋯" on someone else's post, comment or profile opens a sheet with both. A report has a reason and maybe a note, and goes to the developer. A block hides the two of you from each other everywhere in the app and ends any follow between you. Settings lists who you blocked. The person is not told of either. Both need signal. This is covered by tests but not checked on a phone, see [F08](FIXES.md#f08-report-and-block) for that and for the known limits.

### See the mountains around you

"3D" on Record's map turns it into real mountains, in the same place, before Start, while recording and while paused. The clock, the numbers and the buttons below stay. "2D" turns it back. You keep looking at the same place, and the map goes on following you if it did. Close to the ground the 3D map stands a little further back, or one slope would fill it. A chip shows how high you are. One finger drags the 3D map, two zoom, turn and tilt it. On both maps dragging stops the following, and Recenter brings you back.

Underneath they are two maps, on purpose. The flat one is native and light, works without signal and is what you start with. The 3D one is a web page that exists only while you look at it.

- **No blank moment.** The new map loads behind the one you see, which goes away once the new one is drawn.
- **Recording does not depend on it.** Both maps only read what the recorder already has. Switching, or a page that fails, changes nothing about the hike.
- **The 3D page is taken down** in the background, on another tab, in the stats view and at Finish. It uses much memory, and an iPhone closes apps that do that in the background, which would stop the recording. When you come back you see the flat map, and 3D loads again if you had chosen it. After Finish the map is flat.
- **Without signal,** or if nothing shows within 12 seconds or the page crashes, the flat map stays or comes back with a short note. What has loaded in 3D stays if the signal goes, and missing parts are asked for again every 15 seconds. If only the mountains are missing, a note says so.
- **Height** is the land's height at your spot in the height tiles, not the GPS altitude, which is less reliable. There is no chip while it is unknown.

The magnifier beside it opens a [place search](../src/features/map-search/map-search.tsx). Picking a place moves the map there, stops the following and marks the place with its name, in 2D and 3D. The mark goes when you clear or close the search, or tap Recenter. It needs signal. Recording is not affected.

[The rules of the switch](../src/features/record/map-switch.ts) are plain functions, and [the map itself](../src/features/record/switch-map.tsx) knows nothing of the recorder, so other screens can use both. [The 3D scene](../src/features/record/live-3d-scene.ts) runs in a web page of its own, made like the replay's below, and both share [the mountains](../src/features/replay/map-mountains.ts). The page gets your spot, the line, the searched place and the colors, never an account, a token or the API's address. A line of more than 1,500 points is [thinned for drawing](../src/features/record/live-3d-line.ts). It draws only when something changes. The logic is covered by tests and the scene was checked in a desktop browser, but not on a phone.

### Replay a hike

"Play hike", on the hike screen's map or a post's route picture, opens a full-screen replay. A dot walks the route in 30 seconds, the camera follows, and distance, height and climb count up to the hike's own totals. A bar goes to any moment. Touching the map does nothing.

- **Your hike, with its points on this phone,** keeps your real pace. Each break is shortened to at most a second. A hike downloaded from the server has no points here and plays like someone else's.
- **Anyone else's hike** uses the route the server lets you see, at a steady speed. Times and stops are never shown or worked out. Where a privacy zone cuts the route nothing is drawn: the dot fades out and the camera moves to the next part. The API sends the parts in walking order.
- **Height** comes from your own points, or else from the map. If neither knows it, that number is left out.

[The plan](../src/features/replay/timeline.ts) is one set of plain functions that both maps follow. The [3D map](../src/features/replay/replay-map-3d.tsx) is MapLibre GL JS in a web view, as an Expo DOM component, because the native map library has no mountains. Its page and code ship inside the app. It gets the route, the numbers and the colors, never an account, a token or the API's address, and it cannot open other pages. The line behind the dot is [its own map layer](../src/features/replay/walked-line.ts), so the ground is not repainted as the line grows. It uses a MapLibre feature marked experimental; if the phone refuses it, an ordinary, slower line is drawn.

The [simple map](../src/features/replay/replay-map-flat.tsx) is the app's usual one. It takes over when the phone cannot draw 3D, the page fails, or nothing shows within 12 seconds. A button switches between the two. If only the mountains cannot load, the 3D map plays without them.

It starts by itself, except when the phone asks for less motion. Then it waits for Play and the camera does not turn. It pauses when you leave the app or the screen. The logic is covered by tests and the 3D page was checked in a desktop browser, but not on a phone.

## Where data lives

| Place | What is there |
| --- | --- |
| SQLite `trail.db` | Tables `hikes`, `track_points`, `outbox`, `posts`, `post_photos`, `settings`, `hike_deletions` and `post_deletions` (deleted here, not yet on the server). Eleven [migrations](../src/db/migrations.ts), tracked by `user_version`. The heading of each point is only kept here, for smoothing; it is not uploaded or exported. Foreign keys and WAL are on. Times are epoch milliseconds. Everything shares one connection and [takes turns](../src/db/take-turns.ts), a whole transaction at a time. This is covered by tests but not checked on a phone, see [F04](FIXES.md#f04-points-rolled-back). |
| SecureStore | The [session and a copy of your user](../src/features/auth/session-storage.ts), and the ID of the push token. |
| App files | Photos waiting to upload (`post-photos`) and imported GPX files waiting to upload (`gpx-imports`). Both are deleted once the server has them, or with their hike or post. GPX exports go to the cache. |
| MapLibre storage | Downloaded regions and the cache of map tiles you have viewed. |
| Server | Accounts, hikes and their points, posts, photos, comments, likes, follows, blocks, reports, privacy zones and achievements. A report keeps a copy of the reported words for up to a year. |

Feed, profile numbers, stamps and privacy zones are held in memory only. They are fetched again after a restart.

## Offline

| Works without signal | Needs signal |
| --- | --- |
| Opening the app once signed in | Signing in and signing up |
| Recording, pausing, finishing and saving | The first upload and final numbers |
| History and hike screens, for hikes on this phone | Loading the feed, comments, likes, follows and search, reporting, blocking |
| Deleting a hike or a post, and editing a hike (the server is told later) | Taking a deleted or hidden hike away from others, deleting a comment |
| Replaying your own hike on the simple map, if its points are on this phone | The 3D replay, the 3D map on Record, and replaying anyone else's hike |
| Writing a post (it is queued) | Achievements and privacy zones after a restart |
| GPX import and export | Downloading a map region, place search |
| Settings | Deleting the account |

The map draws without signal only where you downloaded a region or recently viewed tiles. Recording works without any map. [OpenFreeMap's terms](https://openfreemap.org/tos) allow downloads with at most 4 requests at a time, which is [set on Android](../plugins/with-map-requests.js), or with MapLibre's own download at its default settings, which the iPhone uses. An iPhone pauses a download while the app is in the background. Downloading on an iPhone has not been tried yet. Regions are downloaded for the dark style, so the hike map stays dark even in the light theme, and the track and dots on it keep the dark colors. A region holds zoom levels 6 to 14, up to 3,000 tiles or 50 MB, and all regions together up to 2 GB. See [offline-area.ts](../src/features/offline-maps/offline-area.ts).

## Sync and retry

[sync.ts](../src/sync/sync.ts) runs when the signed-in app opens, when the internet comes back, when the app returns to the front, when the phone moves onto Wi-Fi, when a retry is due and after a save, post, import, edit or deletion. Only one run is active at a time. There is no separate background upload task, so a hike saved offline may wait until you open the app.

- The outbox holds five kinds of items: `hike`, `post`, `hike_edit`, `hike_delete` and `post_delete`. A waiting edit or deletion is not counted as a hike waiting to upload.
- Each run downloads past hikes missing from the phone (10 at a time), [works through the outbox](../src/sync/process-outbox.ts) and then asks for final numbers.
- A failed upload waits 1, 2, 4, 8, 16 and 32 minutes, then an hour between tries. A returning connection or Retry cuts the wait short. See [retry.ts](../src/sync/retry.ts).
- A 400, 403, 404 or a 409 other than missing points will not be retried. The hike is marked Failed, stays on the phone and offers Retry. An import that is too large (413) does the same.
- A deletion or an edit is never given up on. Any error except "no such hike" or "no such post" is tried again, with the same waits.
- Waiting does not count as a failed try: photos for Wi-Fi, an edit for its hike's upload, or a new post for the old one's deletion. Such an item is looked at again as soon as another one has left the queue.
- A 401 refreshes the session once. If the server rejects the refresh token, you are signed out, even during a hike (see [accounts on one phone](#accounts-on-one-phone)). If it cannot be reached, you stay signed in.
- If the API answers that the app is too old (426), an update page covers the app. A hike in progress can still be finished.

## Accounts on one phone

Each hike carries its owner's ID. History, counts and the outbox show and upload only the signed-in account's rows, and posts follow their hike. Hikes saved before owners were recorded are [claimed](../src/sync/claim-hikes.ts) only when the server confirms they are yours.

- A sync run stops when its account signs out. What is left, edits and deletions too, stays queued and goes when that account signs in again. This is covered by tests but not checked on a phone, see [F02](FIXES.md#f02-uploads-after-an-account-switch).
- A reply that arrives after its account signed out, such as refreshed tokens or profile details, changes nothing for whoever is signed in by then. This is covered by tests but not checked on a phone, see [F03](FIXES.md#f03-late-token-refresh).
- Sign out keeps the data on the phone. It is blocked while a hike is recording or paused, or finished but not saved or discarded yet. So is deleting the account.
- When a session ends, for any reason, everything of that account [in memory is cleared](../src/features/auth/session-end.ts): the hike on Record, loaded data, upload counts and badge news. This and the next point are covered by tests but not checked on a phone, see [F23](FIXES.md#f23-unsaved-hike-shown-to-the-next-account).
- If the login ends by itself during a hike, recording goes on, and the hike is picked up when the same person signs in again. If someone else signs in, it is paused first and waits for its owner. A finished hike that was not saved yet is in its owner's History when they are back, without a name.
- Resetting a forgotten password signs you in on this phone and out on all others, within 15 minutes. For those phones the session ends by itself, as above, and their hikes wait for the next sign-in. This is covered by tests but not checked on a phone, see [F07](FIXES.md#f07-password-reset).
- Deleting the account removes it on the server first, then that account's rows and files on the phone. You confirm with your password, or with Google if the account has no password.
- Settings and offline regions belong to the phone and are shared.

## Outside services

| Service | When | What it receives |
| --- | --- | --- |
| Your own API | Signed in | Account details, hikes with their points, posts, comments, privacy zones, who you block, what you report and why, the phone's model name, the app version and a push token if there is one. |
| The API's photo storage | Posting photos | The photo files, sent straight to a link the API hands out. |
| [OpenFreeMap](../src/config/map.ts) | Showing or downloading a map, a replay's and the 3D map's too, and when Profile or Offline maps checks the map version | Requests for the tiles of the area shown, which shows roughly where you are looking. |
| [Terrain Tiles on AWS](../src/config/replay-map.ts) | Only while a 3D replay or the 3D map on Record is open | Requests for the height tiles around the hike or the part of the map you look at, which shows roughly where that is. No account, name or token. |
| [Photon](../src/features/map-search/place-search.ts) | Only when you search for a place | What you typed and roughly the middle of the map: rounded to two decimals, about 1 km, because on Record that is where you are. |
| Google | Only when you tap a Google button | A sign-in request. A Google profile picture, if your account has one, is loaded from the address Google gave. |
| [Sentry](../src/config/sentry.ts) | Only if a DSN is set | Errors and crashes. The app turns off default personal data and removes request bodies and URL queries. |
| [Expo push](../src/features/notifications/push-token.ts) | After you allow notifications | A request for a push token. Current builds have no Firebase setup, so none is issued. See [F12](FIXES.md#f12-push-notifications). |

The battery tips link to dontkillmyapp.com and open in your browser only if you tap them.

## Publish the website

[site/](../site/) is the public website: a home page, the privacy policy and support. It is plain HTML and CSS with no build step, no scripts and no requests to other sites. It is not published yet. The app opens two of its pages, see [links.ts](../src/config/links.ts).

1. On Vercel, import this repository.
2. Set Framework Preset to Other and Root Directory to `site`. Leave the build command empty.
3. Deploy, then open `/privacy` and `/support` in a private window.
4. If the address is not `https://bakas.vercel.app`, replace it in [links.ts](../src/config/links.ts) and in the canonical and `og:` tags of the three pages. [A test](../src/config/__tests__/links.test.ts) fails if the app and the pages disagree.

When the app or the server starts to store, send or show something new, change [the policy](../site/privacy/index.html) and its date in the same piece of work.

## Shared distance rules

Distance, climb and moving time come from one set of rules that lives in the API. The app keeps a copy in [tracking/geo](../src/tracking/geo/). Change the rules in the API, then run `npm run sync:geo`. [The script](../scripts/sync-geo.js) with `-- --check` reports a stale copy. CI does not check this, because it has no copy of the API.

On a hike recorded here the rules run on positions the app has already [smoothed](../src/tracking/smooth-track.ts), for the live numbers and in what it uploads, so the phone and the server agree. Imported and downloaded hikes, and hikes finished before this was added, are not smoothed.

In short: fixes less accurate than 30 m and jumps faster than 10 m/s are dropped, a stay of a minute or more within 10 m counts as one spot, steps of less than 5 m add no distance and heights are averaged over a minute. Climb counts in steps of 10 m, or 3 m when it comes from the barometer.

## Code layout

```text
screens    src/app/                       Expo Router routes
features   src/features/                  UI-facing code, one folder per feature
engine     src/tracking, src/sync, src/db work that runs without a screen
shared     src/api, src/components/ui, src/theme, src/config
```

The intent is that each layer uses only the layers below it, so recording and uploading work with no screen open. The engine does not fully follow this: some of it imports from `features/`. See [F22](FIXES.md#f22-engine-imports-feature-code).

| To change | Look in |
| --- | --- |
| A screen's layout | The screen in `src/app/`, then the parts it imports from `src/features/`. |
| The bottom tabs | [app-tabs.tsx](../src/components/app-tabs.tsx), and add the screen under `src/app/(app)/`. |
| Colors, fonts, radii | [tokens.ts](../src/theme/tokens.ts) |
| How a hike is recorded | [recorder-store.ts](../src/tracking/recorder-store.ts) and [location-task.ts](../src/tracking/location-task.ts) |
| How a hike is uploaded | [upload-hike.ts](../src/sync/upload-hike.ts) and [sync.ts](../src/sync/sync.ts) |
| How a hike is deleted | [hike-deletions.ts](../src/db/hike-deletions.ts) and [upload-hike-delete.ts](../src/sync/upload-hike-delete.ts) |
| How a hike is edited | [hike-edits.ts](../src/db/hike-edits.ts) and [upload-hike-edit.ts](../src/sync/upload-hike-edit.ts) |
| How a post is deleted | [post-deletions.ts](../src/db/post-deletions.ts) and [upload-post-delete.ts](../src/sync/upload-post-delete.ts) |
| The replay | [features/replay](../src/features/replay/), and its map colors and credits in [replay-map.ts](../src/config/replay-map.ts) |
| The map on Record | [record-map.tsx](../src/features/record/record-map.tsx) for what floats over it, [map-switch.ts](../src/features/record/map-switch.ts) for the 2D/3D rules, [switch-map.tsx](../src/features/record/switch-map.tsx) for the two maps in one, and [live-track-map.tsx](../src/features/record/live-track-map.tsx) for the flat one. For 3D, the `live-3d-` files beside them and [map-mountains.ts](../src/features/replay/map-mountains.ts), which the replay shares |
| The website and privacy policy | [site](../site/), see [publish the website](#publish-the-website) |
| Reporting and blocking | [features/moderation](../src/features/moderation/) |
| A table or query | [src/db](../src/db/). Schema changes are new entries in `MIGRATIONS`. |
| Number and date formats | [format.ts](../src/features/record/format.ts) and [hike-summary.ts](../src/features/history/hike-summary.ts) |

Tests sit in a `__tests__/` folder beside the code they test. Files are kebab-case, and hooks start with `use-`.

## Platforms

The iPhone comes first and Android second. The iPhone build is configured in [app.json](../app.json) and [eas.json](../eas.json) and the `development` build runs on an iPhone. Recording a real hike on it is still untested, see [F14](FIXES.md#f14-ios). There is no web app in this repository.

[Review known issues](FIXES.md) · [See the release sequence](ROADMAP.md)
