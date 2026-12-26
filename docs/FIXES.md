[Bakas](README.md) / Open findings

# Fixes and verification

P0 blocks a release: personal data or account integrity. P1 is needed before other people use the app. P2 is cleanup, scale and presentation.

The findings come from a source review of commit `869ac30` and static checks on 22 December 2026. The review read the recording, database, sync and sign-in code closely and the screens lightly. Nothing was run on a device or an emulator. [F02](#f02-uploads-after-an-account-switch), [F03](#f03-late-token-refresh), [F04](#f04-points-rolled-back) and [F23](#f23-unsaved-hike-shown-to-the-next-account) were reproduced with throwaway tests that were not kept in the repository. Each "Check" is a proposal that should fail before the fix and pass after it. Paths in the API are written as plain text, because that repository is not public.

## F01 Google account deletion

**P0 · Fixed in code, 22 Dec 2026. Not checked on a phone.** An account that only signs in with Google could not be deleted. The [delete screen](../src/app/%28app%29/%28profile%29/delete-account.tsx) always asked for a password, and [deleteAccount](../src/features/account/delete-account.ts) sent only `{ password }`. `DELETE /me` already accepted a Google ID token for such an account (see [schema.d.ts](../src/api/schema.d.ts) and `src/users/users.controller.ts` in the API). The user object already says `hasPassword` and `googleConnected`. Typing anything into the field got "Enter your password." back. Found by reading the code, not run.

**Risk.** A person could not remove their account and location history from the app.

**Change.** When `hasPassword` is false, the screen has no password field. After "are you sure", Google's account chooser opens and the app sends only `googleIdToken`. Closing the chooser or a refusal from the server leaves the account and the phone as they were. Accounts with a password still confirm with it.

**Check.** Done: [delete-account.test.ts](../src/features/account/__tests__/delete-account.test.ts) deletes a Google-only account and expects the request to carry only `googleIdToken`. It fails when the old `{ password }` body is sent. Still to do: delete a Google-only test account on a phone and confirm it can no longer sign in to the old data.

[Roadmap milestone 1](ROADMAP.md#1-protect-data-and-accounts). Mobile task 48 (reopened).

## F02 Uploads after an account switch

**P0 · Fixed in code, 22 Dec 2026. Not checked on a phone.** A sync run kept going after sign-out. [sync.ts](../src/sync/sync.ts) read the user ID once and [processOutbox](../src/sync/process-outbox.ts) worked through that account's items, but each request took whatever token the store held at that moment, see [auth-middleware.ts](../src/features/auth/auth-middleware.ts). Reproduced in a test: user A had two hikes queued, A signed out and B signed in while a request was in flight, and the rest of A's requests went with B's token.

From reading the code, not run against the server:

- Hike IDs are made on the phone, so the server would create A's hike in B's account. A hike partly uploaded already would instead get a 404, which marks it Failed.
- [Downloading past hikes](../src/sync/download-hikes.ts) used the same captured ID. If the switch landed before the server's list was read, B's hikes could be saved as A's.
- Any request that got a 401, not only a sync request, was sent again with whatever token was current, so A's could go out as B's.

**Risk.** One person's route ended up in another person's account. The window was narrow.

**Change.** Every request in a sync run checks, after it is signed and just before it is sent, that the account it is for is still the one signed in (see [account-guard.ts](../src/sync/account-guard.ts)). If not, the run stops and the queue stays as it was, with no failed try counted. A run asked for by the next account follows. A request that got a 401 is sent again only while the account that sent it is still signed in. A request already on its way when A signs out is not cancelled; it carries A's token. A token refresh that finishes after a switch no longer changes the next session, see [F03](#f03-late-token-refresh).

**Check.** Done: [account-switch.test.ts](../src/sync/__tests__/account-switch.test.ts) switches accounts, or only signs out, during each request of a hike upload, and also during post, GPX import and download requests. It expects no later request, an unchanged queue, and an upload once A is back. [token-refresh.test.ts](../src/features/auth/__tests__/token-refresh.test.ts) covers the 401. Both fail on the old code. Still to do: on a phone, sign out during a long upload, sign in as another test account, and confirm the hike appears only in the first account after signing back in to it.

[Roadmap milestone 1](ROADMAP.md#1-protect-data-and-accounts). Mobile task 51.1.

## F03 Late token refresh

**P0 · Fixed in code, 22 Dec 2026. Not checked on a phone.** [refreshSession](../src/features/auth/refresh-session.ts) saved the returned tokens without checking that the session was still the one it started from. Reproduced in a test: a refresh for A was in flight, A signed out, B signed in, then A's reply arrived. The store and SecureStore then held user B with A's tokens. If the reply was a 401 instead, B was signed out.

Working on the fix turned up more ways for a late reply or a slow save to change the next session. Each was reproduced in a test:

- A request of B's that needed a refresh while A's was still in flight waited for A's and took its outcome.
- A late reply to reading or [editing the profile](../src/features/profile/profile-api.ts), or to [connecting Google](../src/features/auth/google-sign-in.ts), put user A over B, with B's tokens. That also defeated the check added for [F02](#f02-uploads-after-an-account-switch), which trusts the stored user ID.
- An [account deletion](../src/features/account/delete-account.ts) that finished after B signed in signed B out.
- Saves to SecureStore were not ordered, so an older, slower one could finish after a newer sign-in or sign-out.

**Risk.** B's screen showed B while requests acted as A, or the other way around.

**Change.** The [auth store](../src/features/auth/auth-store.ts) changes the session one step at a time, in the order asked for, and checks right before saving that the change is still for the current session. New tokens are saved only if the session still holds the refresh token they were traded for, and a rejected refresh ends only that session. User details are saved only for the signed-in user. Each session has its own refresh request. A deletion that finishes late still wipes A's rows and files but leaves B signed in.

**Check.** Done: [token-refresh.test.ts](../src/features/auth/__tests__/token-refresh.test.ts) holds the refresh reply while someone else signs in, the same person signs in again, or they only sign out, and then answers with tokens or a 401. [auth-store.test.ts](../src/features/auth/__tests__/auth-store.test.ts) covers slow and failing saves, and [profile-api.test.ts](../src/features/profile/__tests__/profile-api.test.ts), [google-sign-in.test.ts](../src/features/auth/__tests__/google-sign-in.test.ts) and [delete-account.test.ts](../src/features/account/__tests__/delete-account.test.ts) the late replies. They check memory and a stand-in for SecureStore, also after a simulated restart, and the cases for every problem above fail on the old code. Still to do: on a phone with a slow connection, switch accounts while a request is under way, then restart the app and confirm the second account is still signed in and sees its own data.

[Roadmap milestone 1](ROADMAP.md#1-protect-data-and-accounts). Mobile task 51.2.

## F04 Points rolled back

**P0 · Fixed in code, 22 Dec 2026. Not checked on a phone.** The app has one database connection, and expo-sqlite's `withTransactionAsync` runs on it. A GPS point [saved](../src/db/track-points.ts) while another transaction was open joined that transaction. The others are [downloading or importing a hike](../src/db/hikes.ts), [creating a post](../src/db/posts.ts) and [wiping an account](../src/db/account-data.ts). If that one rolled back, the point went too, although the save had reported success. Reproduced against the [test database](../src/db/__tests__/test-db.ts), a `node:sqlite` stand-in and not expo-sqlite on a phone: one point saved, none left.

A second transaction started while one was open failed to begin, and its rollback undid the first one. Read in expo-sqlite's source and reproduced against the same stand-in.

**Risk.** Recorded points disappeared without an error. It should have been rare.

**Change.** Everything that uses the connection now [takes turns](../src/db/take-turns.ts), in the order it was asked for, and a whole transaction is one turn. Reads wait too, so a screen never shows half of a transaction. Inside a transaction, code uses the `tx` it is given. Using the outer database there would wait forever, so lint reports it, though it cannot see into helper functions. [types.ts](../src/db/types.ts) explains this, and why expo-sqlite's exclusive variant is still avoided: it uses a second connection where the foreign keys setting does not apply. A GPS save now waits for a download or import that is being written.

**Check.** Done: [take-turns.test.ts](../src/db/__tests__/take-turns.test.ts) saves points while a transaction is open that then fails or succeeds, overlaps two transactions, and records during a download, an import, a post and an account wipe. The cases for lost points and overlapping transactions fail without the queue. The stand-in now begins and rolls back the way expo-sqlite does, but it is not expo-sqlite. Still to do: on a phone, record while past hikes download and while a large GPX file is imported, and confirm that no recorded points are missing and the screens stay responsive.

[Roadmap milestone 1](ROADMAP.md#1-protect-data-and-accounts). Mobile task 51.3.

## F05 Deleting a hike

**P1 · Fixed in code, 22 Dec 2026. Not checked on a phone.** A saved hike could not be deleted. The [hike screen](../src/app/%28app%29/%28history%29/hikes/%5Bid%5D.tsx) offered Share and GPX export only. The API already had `DELETE /hikes/{id}`.

Working on it turned up a related problem, reproduced in a test: Discard on the [Record screen](../src/tracking/recorder-store.ts) deleted the hike from the phone only. If Retry had uploaded the finished hike before it was saved, it stayed on the server and could be downloaded again later.

**Risk.** A wrong or too revealing hike stayed for as long as the account did.

**Change.** The hike screen has a "Delete hike" button. It first says what goes: the hike and route, its post, and the XP and stamps you may lose, because the server works those out again. The hike, its post and their files leave the phone at once, also offline. In the same [transaction](../src/db/hike-deletions.ts) the phone notes the deletion and queues it, so [downloading past hikes](../src/sync/download-hikes.ts) can't bring the hike back. The [server is told](../src/sync/upload-hike-delete.ts) in the next sync run, only while the hike's owner is signed in. This is retried until it works and never given up on. An upload of the same hike or post that is under way stops, and the deletion follows it. Discard now works the same way. A finished hike that Record still shows is cleared there too when it is deleted from History. A hike being recorded or paused can't be deleted.

**Check.** Done: [delete-hike.test.ts](../src/sync/__tests__/delete-hike.test.ts) deletes offline, restarts and reconnects, answers with errors, deletes during each request of a hike, post and GPX upload, and switches accounts. Its test for Discard fails on the old code. [hike-deletions.test.ts](../src/db/__tests__/hike-deletions.test.ts) covers the transaction and [delete-hike-message.test.ts](../src/features/history/__tests__/delete-hike-message.test.ts) the wording. The server in these tests is a stand-in. Still to do: on a phone, delete a shared hike in airplane mode, restart, reconnect, and confirm that a second account no longer sees it and that it does not come back in History.

**Known limits.** The API hides a deleted hike at once and erases it after 30 days. Its clean-up job then removes the route, the points, the post, the photos, and the likes and comments, and keeps an empty record with the ID, the owner and the date it was deleted, so an old phone cannot bring the hike back. The ID also shows when the hike was started, because phones make IDs from the time. The erasing is new in the API and starts once that version is deployed. Other phones that already have the hike keep their copy, see [F19](#f19-server-changes-after-sync).

[Roadmap milestone 2](ROADMAP.md#2-let-people-undo-things). On the task board as an unnumbered suggestion, "Delete a saved hike".

## F06 Undoing a share

**P1 · Fixed in code, 22 Dec 2026. Not checked on a phone.** In the app there was no way to delete a post or a comment, rename a hike after saving it, or change who can see it after sharing. The API already had `DELETE` for posts and comments, and `PUT /hikes/{id}` takes a title and a visibility. [New post](../src/app/new-post/%5BhikeId%5D.tsx) preselected Public.

Working on it turned up a related problem, found by reading the API: the name field after Finish allowed 120 characters, but the API takes 100 and refuses a longer name for good, so such a hike was marked Failed. The field now stops at 100.

**Risk.** A hike shared by mistake stayed visible.

**Change.**

- **Edit a hike.** "Edit hike" on the [hike screen](../src/app/%28app%29/%28history%29/hikes/%5Bid%5D.tsx) opens a sheet with the name and Public, Followers or Only me. The change is [saved and queued](../src/db/hike-edits.ts) in one step, also offline, and always counts as newer than the version it replaces, even if the phone's clock is behind. [Sending it](../src/sync/upload-hike-edit.ts) waits until the hike itself is uploaded, sends again if the hike was edited meanwhile, and is never given up on. If the hike was edited later on another phone, that version is shown here instead. "Only me" also hides the post, and is sent before a post whose photos were still uploading.
- **Delete a post.** The "⋯" on your own posts in the feed, and "Delete post" on the hike screen, ask once and then remove the post from the phone, also offline. The hike stays and becomes Only me, sent like any other edit and before the deletion, because without its post a public hike could still be opened by someone who has its ID. The deletion is [noted and queued](../src/db/post-deletions.ts) like a hike's, see [F05](#f05-deleting-a-hike). Sharing the hike again asks again who can see it and makes a new post, which [waits](../src/sync/upload-post.ts) until the server has deleted the old one, because it allows one post per hike.
- **Delete a comment.** Your own comments, and all comments under your own post, have a bin in the [comments sheet](../src/features/feed/comments-sheet.tsx). Like adding one, it needs signal.
- **Default.** New post starts on Followers, not on the design's Public. A hike shows where someone walked, so Public should be a deliberate tap.

**Check.** Done: [undo-share.test.ts](../src/sync/__tests__/undo-share.test.ts) edits a hike and deletes a post offline, across a restart, during each request of an upload, after errors and lost answers, and with two accounts. It also shares a hike again while the deletion waits, and checks that a hike whose post is deleted ends up as Only me on the phone and the server. The main guards behind these cases were each removed once to see their tests fail. [hike-edits.test.ts](../src/db/__tests__/hike-edits.test.ts) and [post-deletions.test.ts](../src/db/__tests__/post-deletions.test.ts) cover the transactions, and [delete-comment.test.ts](../src/features/feed/__tests__/delete-comment.test.ts) the comments. The server in these tests is a stand-in. Still to do: on a phone, share a test hike, then set it to Only me, and separately delete its post, both in airplane mode. Reconnect, and confirm with a second account that it can no longer see either.

**Known limits.**

- Deleting a post whose hike is not on this phone does not change who can see the hike. A public hike can then still be opened through the API's public hike address by someone who has its ID, although the app shows it nowhere. Once the hike has been downloaded, set it to Only me to close that.
- The API hides a deleted post at once and erases its caption, photos, likes and comments after 30 days, like [a deleted hike](#f05-deleting-a-hike). The hike itself is not touched.
- An edit sends the name and the visibility together. A phone that has not heard of a change made on another phone, see [F19](#f19-server-changes-after-sync), can undo it by editing something else later.
- If the server cannot delete a post at once, reloading the feed shows it again until a later try works. The same goes for a deleted hike's post.

[Roadmap milestone 2](ROADMAP.md#2-let-people-undo-things). Mobile task 51.4.

## F07 Password reset

**P1 · Fixed in code, 23 Dec 2026. Not checked on a phone.** Neither the app nor the API could reset a password. [Sign in](../src/app/sign-in.tsx) had no such link, and the API had no route for it.

**No real email is sent yet.** Until the API has an SMTP service configured (`MAIL_PROVIDER`, `SMTP_URL` and `MAIL_FROM`), it only writes the email to its log, and in production not even that.

**Risk.** A forgotten password lost the account.

**Change.** "Forgot password?" on sign-in opens two screens. [The first](../src/app/forgot-password.tsx) asks for the email. [The second](../src/app/reset-password.tsx) takes the 6-digit code from that email and a new password, and signs in the way sign-in does. The suggestion here was a link in the email. A code was chosen because it needs no website and also works when the email is read on another device.

- The answer is the same whether or not the email has an account. An account that only uses Google gets an email that says so, without a code.
- A code works for 15 minutes and once, allows 5 tries, and is replaced by a newer one. An account gets at most 3 emails per hour. "Send again" waits 60 seconds.
- Setting the password signs out every other phone and sends a second email that says it was changed. Hikes waiting on those phones stay there and upload after the next sign-in.
- The email is kept [in memory only](../src/features/auth/password-reset-store.ts), and the code and password never leave the second screen except in the request.

**Check.** Done: [password-reset.test.ts](../src/features/auth/__tests__/password-reset.test.ts) covers the requests, double taps, refusals and the session, [password-reset-store.test.ts](../src/features/auth/__tests__/password-reset-store.test.ts) the waiting time and [validation.test.ts](../src/features/auth/__tests__/validation.test.ts) the code field and messages. [account-switch.test.ts](../src/sync/__tests__/account-switch.test.ts) ends a session like a reset on another phone does, and checks that the waiting hikes upload after a reset here. The server in these tests is a stand-in. The API has its own tests, and one pass over HTTP against a local copy worked: the old password was refused, the new one accepted. Still to do: with a real mail service, reset a test account's password on a phone, switching to the mail app and back for the code, and confirm that a second phone is signed out and keeps a hike it has not uploaded.

**Known limits.**

- Another signed-in phone can go on reading and writing for up to 15 minutes, until its access token runs out.
- If Android closes the app while you read the email, the screens start over. "I already have a code" on the first one goes on without a new email.
- Someone who knows your email can use up your 3 emails or your 5 tries, which holds up a reset for up to an hour. They get nothing from it.
- Emails are not verified at sign-up. An account made with a mistyped address can only be reset by whoever reads that address.

[Roadmap milestone 4](ROADMAP.md#4-get-ready-for-other-people). Mobile task 51.5.

## F08 Report and block

**P1 · Fixed in code, 23 Dec 2026. Not checked on a phone.** Neither the app nor the API could report content or block a person. Following needs no approval, so Followers posts are open to anyone who follows.

**No email about a report is sent yet.** Like the reset codes in [F07](#f07-password-reset), it needs a mail service, and the API also needs an address to send it to (`REPORTS_EMAIL`). Until then a report is only saved and noted in the API's log.

**Risk.** A person could not stop someone from seeing or commenting. App stores expect report and block in apps with user content.

**Change.** Someone else's post, comment and profile each have a "⋯" that opens [one sheet](../src/features/moderation/moderation-sheet.tsx) to report it or block the person. The design has no screens for this, so it reuses the look of the comments sheet and Settings.

- A block works both ways. Neither sees the other's profile, hikes, posts, comments or likes, finds them in search or can follow them, and any follow between them ends. The API answers as if the other person does not exist, so it does not tell who blocked whom. Comments and likes by someone the post's author has blocked are hidden from everyone.
- The app [takes the person out](../src/features/moderation/moderation-api.ts) of every list it has loaded at once, then loads the lists again.
- [Blocked people](../src/app/%28app%29/%28profile%29/blocked-people.tsx) in Settings lists them, with "Unblock". Follows do not come back.
- A report has one of four reasons and a note if you like. The API keeps a copy of the reported words, so editing or deleting them does not hide them. The developer handles reports with a command in the API, which can also remove a post or a comment. The person is not told.
- Both need signal. Nothing waits in the outbox.

**Check.** Done: [moderation-api.test.ts](../src/features/moderation/__tests__/moderation-api.test.ts) covers the requests, the lists after a block and an answer that comes after signing out, [moderation-rules.test.ts](../src/features/moderation/__tests__/moderation-rules.test.ts) the wording and what a report sends, and [gone-post.test.ts](../src/features/feed/__tests__/gone-post.test.ts) liking and commenting on a post that is gone. The server in these tests is a stand-in. The API has its own tests, which check a block in both directions on every route that shows people. Still to do: on a phone, block one test account from another, from a post, a comment and a profile. It fails if the blocked account can still see posts, comment or follow, or if the sheet over the comments misbehaves with the keyboard or the back button.

**Known limits.**

- Anyone who is signed out can still open the link of a Public hike, and so can a blocked person who signs out.
- There is no way to suspend an account yet. A reported person can only be blocked, or their posts and comments removed one by one.
- The copy of the reported words is kept for up to a year. The privacy policy ([F11](#f11-privacy-policy-and-data-credits)) must say so.
- After the developer removes a post, its author's phone still shows the hike as shared in History. Editing the hike there makes it visible through its link again, but not its post.
- Whoever has blocked you cannot be blocked by you, because for you they do not exist.

[Roadmap milestone 4](ROADMAP.md#4-get-ready-for-other-people). Mobile task 51.6.

## F09 Unreported failures

**P1 · Open.** Failures the app handles are only logged. There are 51 `console.warn` calls in `src` outside tests, including a failed GPS save in [location-task.ts](../src/tracking/location-task.ts), and nothing calls `captureException`. Source map upload is off (`disableAutoUpload` in [app.json](../app.json)), so stack traces from release builds would be unreadable. Unhandled errors and render errors do reach Sentry when a DSN is set, see [sentry.ts](../src/config/sentry.ts).

**Risk.** A hike that fails to save on a tester's phone leaves no report.

**Suggested change.** Report the failures that can lose data, without route or account details, and upload source maps in release builds.

**Check.** Force a GPS save to fail in a release build with a DSN. It fails if no report with a readable stack arrives.

[Roadmap milestone 4](ROADMAP.md#4-get-ready-for-other-people). Mobile task 51.7.

## F10 Recording on a real phone

**P1 · Open.** Recording is unproven on a real phone. The long field test (task 28, reopened) was about 14 minutes on an emulator with a simulated walk. A real walk against a known distance and climb, with the barometer and the screen off (task 50.7), has not started. The live map was tried on a Xiaomi phone in task 25. On an iPhone, a walk in a town drew a zigzag up to about 10 m beside a straight road. Recording now asks for the iPhone's best accuracy and [smooths the track](../src/tracking/smooth-track.ts), which is tested on simulated walks only. The code is in [location-task.ts](../src/tracking/location-task.ts), [pressure.ts](../src/tracking/pressure.ts) and [battery-optimization.ts](../src/tracking/battery-optimization.ts).

**Risk.** The main promise, a complete and accurate record, may not hold on a long hike.

**Suggested change.** Walk a measured route for over two hours with the screen locked and in airplane mode. Note battery use, swipe the app away, and try a phone with an aggressive app killer.

**Check.** Choose the allowed error for distance and climb before the walk. It fails if either is outside it or the track has gaps.

[Roadmap milestone 3](ROADMAP.md#3-prove-it-on-a-real-phone). Mobile task 50.7.

## F11 Privacy policy and data credits

**P1 · Built, 26 Dec 2026. Not published, not checked on a phone.** The app linked to no privacy policy, and nothing credited the Copernicus elevation data the server uses.

**Risk.** The app collects background location, and stores require a policy. The elevation data's license asks for a credit.

**Change.** The [privacy policy](../site/privacy/index.html) and a [support page](../site/support/index.html) are part of the website in [site/](../site/). [Settings](../src/app/%28app%29/%28profile%29/settings.tsx) opens both, and has a [credits screen](../src/app/%28app%29/%28profile%29/map-credits.tsx) with the license's own words. [Sign up](../src/app/sign-up.tsx) and [sign in](../src/app/sign-in.tsx) link to the policy and state the minimum age of 13.

Left to do:

- Publish the site, see [publish the website](APP.md#publish-the-website). Until then the links in the app lead nowhere.
- Add to the policy, before release: the names of the hosting, photo storage and email companies, how long server backups and logs keep deleted data, and whether Sentry and NestJS Observe are on.
- Fill in the privacy forms of the App Store and Google Play so they match the policy.

**Check.** Done: [links.test.ts](../src/config/__tests__/links.test.ts) and [credits.test.ts](../src/config/__tests__/credits.test.ts). Still to do: open the policy, the support page and the credits from the installed app. It fails if any of them cannot be reached.

[Roadmap milestone 5](ROADMAP.md#5-release-on-iphone-then-android). Mobile task 51.9.

## F12 Push notifications

**P1 · Open.** Push notifications do not arrive. The app registers tokens, but the build has no Firebase setup, see the comments in [push-token.ts](../src/features/notifications/push-token.ts). The API has an Expo sender chosen by `PUSH_PROVIDER`, whose default only logs. Never tested on a phone.

**Risk.** People learn of stamps and levels only when they open the app.

**Suggested change.** Add Firebase to the Android build and set `PUSH_PROVIDER=expo` on the server.

**Check.** Close the app, earn a stamp with a test account and wait. It fails if no notification arrives or tapping it does nothing.

[Roadmap milestone 4](ROADMAP.md#4-get-ready-for-other-people). Mobile task 51.8.

## F13 API hosting

**P1 · Open.** The API has no hosting. It runs locally and builds as a Docker image. A host, a managed Postgres with PostGIS, Redis and photo storage are not chosen, and there are no backups. The app's address comes from [env.ts](../src/config/env.ts).

**Risk.** The app cannot be used away from the developer's network. Data has no second copy.

**Suggested change.** Choose the hosting, run migrations on deploy, back up the database and photos, and set `EXPO_PUBLIC_API_URL` for preview builds.

**Check.** On mobile data, sign up, record and post a photo. Restore a backup into an empty database. It fails if either does not work.

[Roadmap milestone 4](ROADMAP.md#4-get-ready-for-other-people). Backend tasks 59, 60 and 63.

## F14 iOS

**P1 · Partly done.** The iPhone now comes first. Set up: the bundle ID and URL scheme, the export-compliance answer and the Google sign-in plugin in [app.json](../app.json), the iOS Google client in [google.ts](../src/config/google.ts), a `simulator` profile in [eas.json](../eas.json), and a warning on Record not to swipe the app away. The `development` profile builds on EAS and runs on an iPhone. That first run showed the floating tab bar covering the Start button on Record, now fixed. Problems with the keyboard, the System theme and back button titles are fixed in code, see [F24](#f24-keyboard-theme-and-small-screens).

Still open:

- No hike has been recorded on an iPhone with the screen locked, and the `preview` profile has not been built.
- Google sign-in has not been tried on an iPhone.
- Offline downloads are on since 25 Dec 2026, but no region has been downloaded on an iPhone or drawn there without signal.
- The App Store will probably ask for Sign in with Apple, because the app offers Google sign-in.
- The package name changed, so Android needs a new OAuth client in Google Cloud (package `com.tuplano.bakas` with the SHA-1 of each signing key) before Google sign-in works there again. It also installs as a separate app beside the old one.

**Risk.** Recording on an iPhone could fail in ways nobody has seen, and Google sign-in fails on new Android builds until the new client exists.

**Suggested change.** Record a real hike on the `preview` profile, fix what it turns up, then add the Android Google client and Sign in with Apple.

**Check.** On an iPhone, sign in with Google, record with the screen locked for an hour, upload the hike and replay it. It fails if any step fails.

[Roadmap milestone 3](ROADMAP.md#3-prove-it-on-a-real-phone) and [milestone 5](ROADMAP.md#5-release-on-iphone-then-android).

## F15 Live stats cost

**P2 · Open.** Every batch of fixes recomputes the whole hike: [refreshHikeStats](../src/tracking/hike-stats.ts) rereads all points and reruns the rules. This is deliberate, so the numbers cannot drift. Measured with Node 26 on a desktop computer, rules only and without SQLite:

| Points | Time |
| --- | --- |
| 720, moving | about 2 ms |
| 2,880, moving | about 4 ms |
| 5,760, moving (about 8 hours at one fix per 5 s) | about 8 ms |
| 720, all in one spot | about 12 ms |
| 1,440, all in one spot | about 46 ms |

Taking out the GPS wobble ([smoothTrack](../src/tracking/smooth-track.ts), added later) comes on top: about 15 to 20 ms for 10,000 points on a desktop computer, with the phone's headings.

A long rest costs more, growing with the square of the fixes, from [collapseStops](../src/tracking/geo/stops.ts). The 5 m distance filter should keep that rare.

**Risk.** On a cheap phone, a long hike could use more battery or lag the screen.

**Suggested change.** Measure on a cheap phone before changing anything.

**Check.** Choose a time limit per batch, then time a batch with 5,760 stored points on that phone, including SQLite. It fails above the limit.

[Roadmap milestone 3](ROADMAP.md#3-prove-it-on-a-real-phone).

## F16 Screen and end-to-end tests

**P2 · Open.** There are no `.test.tsx` files and no end-to-end tests. The 89% statement coverage counts only files the tests load. See the [Jest settings](../package.json).

**Risk.** A broken button or screen passes CI.

**Suggested change.** Add screen tests for Record, History and New post, and one record-to-save run on an emulator.

**Check.** Break the "Save hike" button on purpose. It fails if the test run still passes.

[Roadmap milestone 6](ROADMAP.md#6-tidy-up).

## F17 Map legibility

**P2 · Built, 25 Dec 2026. Not checked on a phone or in sunlight.** The map was hard to read: the dark OpenFreeMap style is very faint in [screenshots](images/recording.png), taken before this change. The [hike map](../src/features/record/live-track-map.tsx) always uses the dark style, even in the light theme, because offline regions are downloaded for it. The track, the dots and the Recenter button stay readable on it in the light theme, not checked on a phone.

**Risk.** A hiker cannot see trails or roads around them outdoors.

**Change.** The app draws its own [clearer copy](../src/config/dark-map.ts) of the dark style: lighter roads and names, visible water and woods, and dashed sand-coloured trails. It uses the same tiles, fonts and icons as the original, which is still what a region is downloaded with. [Tests](../src/config/__tests__/dark-map.test.ts) cover that and the contrast of trails, minor roads and place names.

**Check.** Outdoors at midday, at normal brightness, pick out the nearest road and trail. It fails if they cannot be seen. Also download a region, turn on airplane mode and confirm that it still draws with its names.

[Roadmap milestone 3](ROADMAP.md#3-prove-it-on-a-real-phone).

## F18 Elevation chart and stats

**P2 · Open.** The numbers on a processed hike come from the server, but the [elevation chart](../src/features/history/elevation-chart.tsx) is drawn from the phone's points.

**Risk.** The chart and the climb figure can disagree.

**Suggested change.** Return a height profile from the server, or say the chart comes from the phone.

**Check.** Take a hike where the server's heights differ from the phone's. It fails if the chart still contradicts the numbers without saying why.

[Roadmap later ideas](ROADMAP.md#later-ideas). A task board suggestion.

## F19 Server changes after sync

**P2 · Open.** Later recalculations and deletions on the server do not reach phones. The app stops asking about a hike once its numbers are the server's ([server-stats.ts](../src/sync/server-stats.ts)), and [the download](../src/sync/download-hikes.ts) only adds hikes.

**Risk.** A phone keeps old numbers, or a hike deleted on the server.

**Suggested change.** Have the API list what changed since a time, and apply it.

**Check.** Delete a test hike through the API and sync. It fails if the hike stays on the phone.

[Roadmap later ideas](ROADMAP.md#later-ideas). A task board suggestion.

## F20 Old names and wording

**P2 · Partly fixed, 22 Dec 2026.** The README called the app Trail App and the feed a placeholder. It has been rewritten. What remains:

- The GitHub repository has no description.
- The store listing drafts, kept outside the repository, still say Trailing.
- "Final stats from the server" and "track points" in [hike-summary.ts](../src/features/history/hike-summary.ts) are technical. The wording is the design's.
- One API error still says "another Trailing account", and the app shows the server's text for it, see [google-messages.ts](../src/features/auth/google-messages.ts). Found by reading the code.

**Risk.** People see two names and jargon.

**Suggested change.** Add the description, update the drafts and the API message, and settle the two phrases with the design.

**Check.** Search what people can read for "Trail App" and "Trailing". It fails on any match, or if the description is empty.

[Roadmap milestone 6](ROADMAP.md#6-tidy-up).

## F21 Packages behind

**P2 · Open.** On 22 December 2026, `expo-doctor` passed 19 of 20 checks: 22 packages were behind the versions recommended for SDK 58. `npm audit --omit=dev` reported 27 advisories (1 critical, 15 high, 10 moderate, 1 low), many through Expo's build tools. They were not reviewed one by one. `npm audit fix --force` proposes going down to Expo 52, so do not run it. See [package.json](../package.json).

**Risk.** Known bugs and advisories stay in the build.

**Suggested change.** Run `npx expo install --fix`, rebuild, test, then review the advisories that reach the shipped app.

**Check.** It fails if `npx expo-doctor` reports a mismatch or an advisory has no recorded decision.

[Roadmap milestone 6](ROADMAP.md#6-tidy-up).

## F22 Engine imports feature code

**P2 · Open.** The layout says `tracking`, `sync` and `db` do not depend on `features`. They partly do: [recorder-store.ts](../src/tracking/recorder-store.ts), [location-task.ts](../src/tracking/location-task.ts), [sync.ts](../src/sync/sync.ts), [queue-hikes.ts](../src/sync/queue-hikes.ts), [upload-import.ts](../src/sync/upload-import.ts), [download-hikes.ts](../src/sync/download-hikes.ts) and [the API client](../src/api/client.ts) import from `features/auth`, `features/app-update` or `features/gpx`. The imported modules are not screens, so this is about where files sit, not a behavior bug.

**Risk.** The next change can pull screen code into background work without anyone noticing.

**Suggested change.** Move the session, app version and GPX parsing code out of `features`.

**Check.** A lint rule that forbids `@/features` imports in `tracking`, `sync`, `db` and `api`. It fails today.

[Roadmap milestone 6](ROADMAP.md#6-tidy-up).

## F23 Unsaved hike shown to the next account

**P0 · Fixed in code, 22 Dec 2026. Not checked on a phone.** After Finish, the hike waits on the Record screen to be named, saved or discarded. Signing out was allowed at that point, because [signOutBlocker](../src/features/auth/sign-out-rules.ts) only stopped it while a hike was recording or paused, and the [recorder](../src/tracking/recorder-store.ts) was not reset. Reproduced in a test: A finished a hike and signed out, B signed in, and the recorder still held A's hike. When B discarded it, A's hike was deleted from the database.

Working on the fix turned up more of the same. Each was reproduced in a test:

- A login can also end by itself, when the server rejects the token refresh, and at any moment. Nothing in memory was cleared then: the hike on Record, its route, the feed and other loaded data, the upload counts and badge news.
- If it ended while recording, GPS went on saving to A's hike with B signed in, and B's own hike could end up recording at the same time.
- A recorder step still being saved when the session ended put A's hike back on Record afterwards.
- A like or follow that failed because the login had ended put A's lists back in memory. Late answers could also add A's badge news, or change B's list of privacy zones.

**Risk.** One person saw another person's route and could delete a hike that was never uploaded.

**Change.** Signing out and deleting the account wait until the hike is saved or discarded. [session-end.ts](../src/features/auth/session-end.ts) watches the signed-in user and clears everything in memory that belongs to an account at the moment it changes, however the session ended. The hikes on the phone are not touched. A login that ends by itself mid-hike does not stop the recording: points are still saved but not shown, and the hike is picked up when the same person signs in again. If someone else signs in, that hike is paused before anything of theirs can record, and GPS stops unless they have an unfinished recording of their own. Its owner finds it paused. A recorder step under way when the session ends still finishes on its own hike, the next account's steps wait for it, and it no longer changes what is on screen.

**Check.** Done: [session-end-recording.test.ts](../src/tracking/__tests__/session-end-recording.test.ts) ends A's session after Finish, while recording and during each recorder step, then signs in B or A and checks Record, GPS and the database. [session-end.test.ts](../src/features/auth/__tests__/session-end.test.ts) covers the rest of memory, with a real rejected refresh. The cases for every problem above fail on the old code. Still to do: on a phone, finish a hike and confirm that Sign out asks to save or discard it first. Then end the login on the server while recording with the screen locked, and confirm that the points continue after signing back in. Repeat it, sign in as another test account, and confirm that Record is empty and the "Recording your hike" notification is gone.

[Roadmap milestone 1](ROADMAP.md#1-protect-data-and-accounts). Mobile task 51.35.

## F24 Keyboard, theme and small screens

**P1 · Fixed in code, 25 Dec 2026. Not checked on a phone.** The keyboard covered the Name field on Privacy zones, and on Android any field low on an ordinary screen. Settings → System was always dark. The hike map's line and Recenter button were hard to see in the light theme. Discard deleted a finished hike with one tap. On an iPhone, back buttons could read "(app)" and the comment field kept a gap above the keyboard. With large text or on a small phone, Record's panel could push Start hike off the screen.

**Risk.** A hiker cannot see what they type or reach Start, or loses a hike by mistake.

**Change.** [Screen](../src/components/ui/screen.tsx) and [Privacy zones](../src/app/privacy-zones.tsx) move clear of the keyboard, the [app config](../app.json) lets the theme follow the phone, the [Record panel](../src/app/%28app%29/record.tsx) scrolls above its main button and Discard asks first. The config change needs a new build.

**Check.** Done: tests for the [theme sent to the phone](../src/theme/__tests__/appearance.test.ts) and the [sheet padding](../src/components/ui/__tests__/use-keyboard-open.test.ts). No screen is tested, see [F16](#f16-screen-and-end-to-end-tests). Still to do, on an iPhone and a small Android phone: type in the lowest field of each screen, switch the phone between light and dark with System picked, and set the largest text size and confirm that Start hike stays on screen.

[Roadmap milestone 3](ROADMAP.md#3-prove-it-on-a-real-phone).

## F25 Rides in the middle and pauses

**P2 · Open.** The server joins all points of a hike with straight lines and doesn't know about pauses. So two things on the phone can't be right yet:

- Pause doesn't leave out distance. Walking 1.44 km with a pause during a 5 km ride measures 6.44 km.
- A ride between two walks can't be left out. The Finish panel only says that it's there. A ride at the start or end can be left out, see [vehicle.ts](../src/tracking/vehicle.ts).

**Risk.** The distance is too long, and a hike with a ride in it can earn no XP, because the server gives none above 15 km/h for five minutes.

**Suggested change.** Store pauses and parts left out with the hike, send them to the API, and let the shared rules skip the way across them. The rules come from the API, so it changes first.

**Check.** Record a walk, pause, ride, resume and walk on. The distance on the phone and on the server should be the two walks only.

[Roadmap milestone 3](ROADMAP.md#3-prove-it-on-a-real-phone).
