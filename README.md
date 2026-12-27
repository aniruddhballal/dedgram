# dedgram

dedgram records Instagram profiles, reel inventories, engagement observations, and repeated content for research into automated and bot-like activity. The repository contains the desktop collector, an Android capture app, shared research data, and a static public website at [dedgram.vercel.app](https://dedgram.vercel.app/).

## Current workflow

Desktop batch collection is the default for profile details, reel inventories, grid metrics, profile photos, and reel covers. The phone is used for urgent profile saves and individual reel details. Collection, shared-data sync, and website publication are separate steps.

1. Add the profiles to collect to [`profiles/batch.md`](profiles/batch.md), one Instagram profile URL per line.
2. From `collector/`, run `npm run batch`. It collects reel-grid metrics and covers together in one scan, verifies the saved cover files, and then moves to the next account. Use `npm run batch-progress` in another terminal to inspect progress.
3. If you captured reel details on the phone, copy its `reels-<username>.json` files to your Desktop and run `npm run app-data` from `collector/`. It imports all matching Desktop files independently of the batch list. Each account needs saved collector profile details first. For an urgent phone profile save, use the full-workspace import described in the [collector README](collector/README.md#import-a-phone-workspace).
4. From `collector/`, run `npm run sync` to update shared `data/` records for the profiles still listed in `batch.md`. Keep that list until this step finishes. This completes the data preparation stage.
5. From `website/`, run `npm run sync`, then `npm run build`. Sync publishes completed manual cover collections, prepares text analysis, and skips unchanged profiles. Review and organize covers with `npm run covers` before syncing when needed.
6. Run `npm run serve`, review the local site, and run the collector and website tests.
7. Review the Git diff, commit the intended code/data/snapshot changes, and publish the reviewed local build with `npm run deploy` from `website/`. Git pushes skip remote builds by default.

```sh
cd collector
npm run batch
# Optional, after copying mobile reel exports onto Desktop:
npm run app-data
npm run sync
npm test

cd ../website
npm run sync
npm run build
npm test
npm run serve
```

Stop the preview with Ctrl+C after checking it, then commit your changes and run `npm run deploy`. Website sync incrementally refreshes the snapshot and prepares analysis; build reuses unchanged pages and media. Deploy uploads the validated local build without rebuilding it on Vercel. Link the existing Vercel project once as described in [website/README.md](website/README.md#deployment).

## Setup and session recovery

Use Node.js 22 or newer and install dependencies in both `collector/` and `website/`. Install the collector's Playwright browser with `npx playwright install chromium` from `collector/`. Python 3 is required for the website preview server and Firefox session import.

If the collector's Chromium session is logged out, sign in to Instagram in Firefox and run `npm run import-firefox` from `collector/`. The command imports Instagram cookies into the collector's persistent browser profile and checks that the session works. It does not print cookie values. Browser credentials under `collector/.auth/` are ignored by Git.

## Repository map

| Location | Purpose |
| --- | --- |
| [`collector/`](collector/README.md) | Batch collection, mobile data imports, shared-data sync, reports, and maintenance utilities. |
| [`website/`](website/README.md) | Static site source, public snapshot, cover analysis, tests, and preview/build tools. |
| [`app/`](app/README.md) | Native Android app for urgent profile saves and reel detail capture. |
| [`profiles/batch.md`](profiles/batch.md) | Current desktop batch and collector-sync selection. |
| [`profiles/bots.md`](profiles/bots.md) | Master profile list; separate from the current batch. |
| [`profiles/new bots.md`](profiles/new%20bots.md) | New leads. |
| [`profiles/unavailable bots.md`](profiles/unavailable%20bots.md) | Profiles flagged for availability review. |
| [`data/dedgram-catalog.json`](data/dedgram-catalog.json) | Shared catalog of research records. |
| [`data/database/profiles/index.json`](data/database/profiles/index.json) | Indexed usernames used by website sync. |
| `data/database/instagram-user-ids.json` | Numeric account ID registry and observation history, created by the collector's `npm run user-id`. |
| [`phone data record.md`](phone%20data%20record.md) | Historical phone-data audits and import notes. |

Changing a Markdown list does not rename an existing database record. Website sync reads the shared profile index and collector records, independently of `batch.md` and `bots.md`.

## Saved data and publication

Collector records live under `collector/data/<username>/`. Profile fields, current and historical reel observations, field errors, CSV exports, HTML reports, cached images, and run state remain available for review. Missing values stay unknown, recorded zeroes remain zero, and rounded Instagram labels retain their displayed precision.

Phone imports validate account identities and capture checkpoints, preserve newer observations, and archive original exports with hashes. Changed accounts receive before/after snapshots. These archives and histories are currently tracked repository data; unchanged imports do not create another archive. Review and commit genuine data changes together with their import receipts.

The website renders saved records from `website/snapshot/` and validates cover publication against `data/database/manual-cover-groups.json`; it does not collect live Instagram data. Snapshot sync retains earlier valid observations when later scans expose less data. The site includes profile/grid and deep-analysis coverage, engagement totals, geographic and activity charts, repeated text, original square profile photos, completed manual cover collections, and superalbum metrics. The overview also shows the analysis period through the latest saved batch date. The [website README](website/README.md) explains metric and publication rules.

`website/dist/` is generated output. Commit the refreshed snapshot, including prepared cover analysis and media changes. The normal deployment uploads the reviewed local output with `npm run deploy`. Both Vercel configurations skip Git builds by default; `DEDGRAM_GIT_BUILD=1` opts into a change-filtered remote build fallback. See [deployment instructions](website/README.md#deployment).

## Tests

```sh
npm --prefix collector test
npm --prefix website test
```

Collector tests cover parsing, browser adapters against local fixtures, batch sequencing, imports, and evidence handling. Website tests cover dates, coverage totals, reel filters, manual cover publication, superalbum totals, and the analysis period. Tests do not replace reviewing the generated pages and source records.

## Android development

The Android app remains available for phone capture. Its workspace uses `Documents/dedgram/profiles/profile-<username>.json` and `Documents/dedgram/reels/reels-<username>.json`. See the [app README](app/README.md) for capture controls, export layout, and resume behavior.

Build requirements are JDK 17, Android SDK platform 36, and Build Tools 36. From `app/`:

```sh
bash gradlew :app:testDebugUnitTest
bash gradlew :app:assemblePreview
```

On Windows, use `.\gradlew.bat` instead of `bash gradlew`. Optimized preview/release builds are the delivery format; the preview build updates `app/dedgram.apk`. Preserve the existing signing keystore for in-place updates. Detailed build instructions are in the app README.

## Logs and credentials

Npm commands in `collector/` and `website/` write Git-ignored transcripts and summaries under `.logs/collector/` and `.logs/website/`. Each run prints its log path and periodic heartbeats. Logs record command output, timestamps, and exit status; they do not independently establish collection completeness. Cookie/token/password fields and URL query strings are redacted, but logs can still contain collected profile data.

Do not commit browser sessions, credentials, temporary screenshots, or local logs. The public website serves saved files selected by the snapshot build, without a collector process, Instagram login, or backend database.
