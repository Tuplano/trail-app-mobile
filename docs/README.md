# Bakas

Bakas answers two questions for a hiker. Where did I walk, how far and how high? And is that record safe when there is no signal?

The app was called Trail App, then Trailing. It has been Bakas since December 2026. See [brand and interface](BRAND.md). The name's [clearance review](BRAND.md#name) has not been done.

| Guide | When to open it |
| --- | --- |
| [How the app works](APP.md) | Set up the project, follow a hike or find where data lives. |
| [Brand and interface](BRAND.md) | Check the name, mark, colors and type before changing assets or screens. |
| [Fixes and verification](FIXES.md) | See a problem, find the responsible code and check the result. |
| [Roadmap](ROADMAP.md) | Pick the next milestone and see what has to pass before release. |

## Reading this edition

The starting point is [version 1.0.0](../app.json). The app guide describes commit `869ac30`. The brand guide records how the app looks and reads now. The roadmap is proposed work.

Checked on 22 December 2026, on a clean `npm ci` copy of that commit on Linux:

- The type check and lint pass.
- 67 test suites and 571 tests pass. One test is skipped when the API repository is not beside this one: the [check that the shared distance rules match the API](../src/tracking/__tests__/hike-stats.test.ts).
- `node scripts/sync-geo.js --check`, run beside the API repository, reports that the app's copy of the rules matches it.
- `npx expo-doctor` passes 19 of 20 checks, and `npm audit` reports problems. See [F21](FIXES.md#f21-packages-behind).

The review behind the issue list read the recording, database, sync and sign-in code closely and the screens lightly. Nothing was run on a device or an emulator in this review.

No P0 finding is open in code any more, but all five still need a check on a phone: [F01](FIXES.md#f01-google-account-deletion), [F02](FIXES.md#f02-uploads-after-an-account-switch), [F03](FIXES.md#f03-late-token-refresh), [F04](FIXES.md#f04-points-rolled-back) and [F23](FIXES.md#f23-unsaved-hike-shown-to-the-next-account). They were fixed and covered by tests after the check above. So were three P1 findings: [deleting a hike](FIXES.md#f05-deleting-a-hike), [undoing a share](FIXES.md#f06-undoing-a-share) and [password reset](FIXES.md#f07-password-reset), which also needs a mail service before real emails arrive.

## Keeping the guides current

1. Give each new finding a stable F-number in the fixes guide. Record what was observed, the risk, the source and a check that can fail.
2. Link it from one milestone. Mark it complete only with evidence, such as a test name, or a build, a phone and what was seen. Keep the original number.
3. When behavior ships, update the app guide. When a color, a font or the mark changes, update the brand guide with it.
4. Use made-up hikes and accounts in screenshots. Keep real routes and personal information out of the repository.
5. Daily tasks live on the Notion Mobile Tasks board. The roadmap holds release milestones only.
