[Bakas](README.md) / Roadmap

# Release roadmap

The feature work of the first plan is built: recording, sync, social, achievements, offline maps and GPX. Only release work remains. All milestones are proposed. Use each exit condition to decide when to move on. Daily tasks live on the Notion Mobile Tasks board.

## 1. Protect data and accounts

- [x] Let a Google-only account be deleted. See [F01](FIXES.md#f01-google-account-deletion). Evidence: [delete-account.test.ts](../src/features/account/__tests__/delete-account.test.ts). Not checked on a phone yet.
- [x] Stop a sync run when the account changes. See [F02](FIXES.md#f02-uploads-after-an-account-switch). Evidence: [account-switch.test.ts](../src/sync/__tests__/account-switch.test.ts). Not checked on a phone yet.
- [x] Ignore a token refresh that belongs to an earlier session. See [F03](FIXES.md#f03-late-token-refresh). Evidence: [token-refresh.test.ts](../src/features/auth/__tests__/token-refresh.test.ts) and [auth-store.test.ts](../src/features/auth/__tests__/auth-store.test.ts). Not checked on a phone yet.
- [x] Keep GPS points out of other transactions. See [F04](FIXES.md#f04-points-rolled-back). Evidence: [take-turns.test.ts](../src/db/__tests__/take-turns.test.ts). Not checked on a phone yet.
- [x] Clear the finished hike from Record when the account changes. See [F23](FIXES.md#f23-unsaved-hike-shown-to-the-next-account). Evidence: [session-end-recording.test.ts](../src/tracking/__tests__/session-end-recording.test.ts) and [session-end.test.ts](../src/features/auth/__tests__/session-end.test.ts). Not checked on a phone yet.

**Exit condition.** Each of the five has a test that fails without the fix. Met on 22 December 2026. The tests do not run on a phone, and all five still need a check there.

## 2. Let people undo things

- [x] Delete a saved hike, also offline. See [F05](FIXES.md#f05-deleting-a-hike). Evidence: [delete-hike.test.ts](../src/sync/__tests__/delete-hike.test.ts) and [hike-deletions.test.ts](../src/db/__tests__/hike-deletions.test.ts). Not checked on a phone yet.
- [x] Delete posts and comments, change a hike's title and visibility, and start New post on Followers instead of Public. Deleting a post also makes its hike Only me. See [F06](FIXES.md#f06-undoing-a-share). Evidence: [undo-share.test.ts](../src/sync/__tests__/undo-share.test.ts), [hike-edits.test.ts](../src/db/__tests__/hike-edits.test.ts), [post-deletions.test.ts](../src/db/__tests__/post-deletions.test.ts) and [delete-comment.test.ts](../src/features/feed/__tests__/delete-comment.test.ts). Not checked on a phone yet.

**Exit condition.** A hike shared by accident can be fully removed from what others see, including when done offline.

## 3. Prove it on a real phone

- [ ] Build the iPhone development app and get through sign-in, record, upload and replay on it. See [F14](FIXES.md#f14-ios).
- [ ] Walk a real route and compare distance and climb with a known value, with the screen off (task 50.7). See [F10](FIXES.md#f10-recording-on-a-real-phone).
- [ ] Walk a street of known length on an iPhone and on Android. Compare the line with the street and the distance with its length, live and after Finish. Check that the dot, the line and the map glide along without jumps, that dragging the map stops it following, and that "Waiting for good GPS" shows before Start and goes away while standing still. See [F10](FIXES.md#f10-recording-on-a-real-phone).
- [ ] Record a hike of over two hours with the screen locked and in airplane mode. Note battery use. On an iPhone first. On Android, also swipe the app away and try a Xiaomi phone's app killer.
- [ ] Time the live stats on a cheap phone. See [F15](FIXES.md#f15-live-stats-cost).
- [ ] Ride a tricycle and a car while recording, with the screen locked, and check the warning and "Leave it out". Then decide how pauses and rides in the middle should count. See [F25](FIXES.md#f25-rides-in-the-middle-and-pauses).
- [ ] Switch Record's map to 3D during a real hike, on an iPhone and on Android. Check that it changes without a blank moment both ways and keeps the place, that one finger drags it and two zoom, turn and tilt it, that the line and the height follow you, and that Recenter works. Lock the phone for ten minutes with 3D on and check that no part of the hike is missing, and that the flat map shows first and 3D comes back. Do the same with another tab and the stats view. Try it with no signal and with signal that comes and goes. Note battery use and heat over half an hour. See [the 3D map](APP.md#see-the-mountains-around-you).
- [ ] Search for a place on Record's map while recording, in 2D and 3D, also on a small phone with large text. Check that the list ends above the keyboard, that the panel below stays put, that nothing covers anything else, and that the name field after Finish still moves above the keyboard.
- [ ] Read the map in sunlight. See [F17](FIXES.md#f17-map-legibility).
- [ ] Check the keyboard, the System theme and large text. See [F24](FIXES.md#f24-keyboard-theme-and-small-screens).

**Exit condition.** Results are written down with the phone model, system version and numbers, for an iPhone first.

## 4. Get ready for other people

- [x] Add password reset. See [F07](FIXES.md#f07-password-reset). Evidence: [password-reset.test.ts](../src/features/auth/__tests__/password-reset.test.ts), [password-reset-store.test.ts](../src/features/auth/__tests__/password-reset-store.test.ts) and [account-switch.test.ts](../src/sync/__tests__/account-switch.test.ts). Not checked on a phone yet.
- [ ] Give the API a mail service and an address for reports, so reset codes and reports really arrive. See [F07](FIXES.md#f07-password-reset) and [F08](FIXES.md#f08-report-and-block).
- [x] Add report and block. See [F08](FIXES.md#f08-report-and-block). Evidence: [moderation-api.test.ts](../src/features/moderation/__tests__/moderation-api.test.ts), [moderation-rules.test.ts](../src/features/moderation/__tests__/moderation-rules.test.ts) and [gone-post.test.ts](../src/features/feed/__tests__/gone-post.test.ts). Not checked on a phone yet.
- [ ] Report handled failures and upload source maps. See [F09](FIXES.md#f09-unreported-failures).
- [ ] Make push notifications arrive. See [F12](FIXES.md#f12-push-notifications).
- [ ] Host the API with backups. See [F13](FIXES.md#f13-api-hosting).

**Exit condition.** A tester away from the developer's Wi-Fi signs up, records, shares and gets a push notification.

## 5. Release on iPhone, then Android

iPhone:

- [ ] Add Sign in with Apple. See [F14](FIXES.md#f14-ios).
- [ ] Release through TestFlight.

Both:

- [ ] Publish the website with the privacy policy, after adding the names of the hosting, photo storage and email companies. The app's links and data credits are built. See [F11](FIXES.md#f11-privacy-policy-and-data-credits).
- [ ] Finish the [name review](BRAND.md#name) and check the [app IDs](BRAND.md#identifiers-kept) before the first store upload.
- [ ] Make the store text and graphics under the name Bakas: a 512 px icon, a 1024 by 500 feature graphic and screenshots.
- [ ] Prepare a demo account and the background location video.
Android:

- [ ] Add the Android OAuth client for the new package name. See [F14](FIXES.md#f14-ios).
- [ ] Publish the Google sign-in consent screen and add the SHA-1 of Play's signing key.
- [ ] Fill in the data safety form.
- [ ] Make the release build with EAS and finish task 52.

**Exit condition.** The app is live in TestFlight, then in Play internal testing, with no open P0 or P1 finding.

## 6. Tidy up

- [x] Rewrite the README under the name Bakas and describe the app as it is. Evidence: [README.md](../README.md).
- [ ] Clear the rest of the old names and technical wording. See [F20](FIXES.md#f20-old-names-and-wording).
- [ ] Add screen and end-to-end tests. See [F16](FIXES.md#f16-screen-and-end-to-end-tests).
- [ ] Update packages and review the advisories. See [F21](FIXES.md#f21-packages-behind).
- [ ] Move shared code out of `features`. See [F22](FIXES.md#f22-engine-imports-feature-code).

**Exit condition.** The checks for these findings pass in CI or are recorded with a date.

## Later ideas

Each of these needs a decision before any work. None is planned.

- **Server height profile.** Decide whether the API returns heights for the chart. See [F18](FIXES.md#f18-elevation-chart-and-stats).
- **Changed-since sync.** Decide how phones learn about server changes and deletions. See [F19](FIXES.md#f19-server-changes-after-sync).
- **Offline feed cache.** Decide how much to keep on the phone, and whose posts may be stored.
- **A page per offline region.** Decide what it shows that the list does not.
- **Nearby feed.** The design has a Nearby tab. The app leaves it out because the API has no such feed. Decide what "nearby" means without exposing where people live.
- **Profile picture upload.** It needs an API endpoint first.
- **New stamp kinds.** Decide which ones reward something safe to chase.
- **Disconnect Google.** Decide what happens to an account with no password.
- **Username for new Google users.** Decide whether to ask at first sign-in instead of making one from the email.
- **Notifications for follows, likes and comments.** Decide which are on by default.
- **Quieter MapLibre errors in development.** No decision needed beyond doing it: a small change.
