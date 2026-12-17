# dedgram

dedgram is a research toolkit for examining how Instagram profiles and reels are collected, classified, and preserved over time. The project began as a phone-assisted profile catalog and now includes a staged local collector plus a public, static research showcase.

The public project explores a question rather than asserting a conclusion: how much of the visible internet may be shaped by automated or bot-like accounts generating engagement for one another? dedgram records the profiles and reels that make up the current evidence set, one reel at a time.

## Project map

| Folder or file | What it does | Current role |
| --- | --- | --- |
| [`app/`](app/README.md) | Native Android app and accessibility service used to capture Instagram profiles and reels from the visible Instagram UI. | Active phone collection tool |
| [`data/`](data/) | Shared catalog indexes and persisted profile analysis records. | Shared research data |
| [`collector/`](collector/README.md) | Playwright-based local collector, local UI, staged runs, reports, retries, and immutable run history. | Current analysis workspace |
| [`website/`](website/README.md) | Static-site source, committed public snapshot, build scripts, and generated Vercel output. | Current public website |
| [`data/dedgram-catalog.json`](data/dedgram-catalog.json) | Canonical repository catalog of captured profile records. | Shared catalog |
| [`app/dedgram.apk`](app/dedgram.apk) | APK snapshot for transferring or installing the Android collector. | Installation artifact |
| [`vercel.json`](vercel.json) | Root Vercel configuration. It builds `website` and serves `website/dist`. | Public deployment configuration |

The Android app, collector, shared data store, and public showcase have separate responsibilities. The public website is built from a snapshot; it does not run the collector or access Instagram.

## Current workflow

### Headless batch to website

For reel details captured on mobile, copy `reels-<username>.json` exports onto your Desktop and run `npm run app-data` from `collector/`. It imports them into collector records and shared data, preserves the originals, and skips unchanged observations. See [Desktop imports](collector/README.md#import-reel-exports-from-desktop).

Put one Instagram profile URL per line in [`profiles/batch.md`](profiles/batch.md), then run these steps. Keep new leads in [`profiles/new bots.md`](profiles/new%20bots.md) and accounts that need availability review in [`profiles/sus del bots.md`](profiles/sus%20del%20bots.md).

| Step | Folder | Command | What it does |
| --- | --- | --- | --- |
| 1 | `collector/` | `npm run batch` | Reads `profiles/batch.md` and collects profile details, reel URLs and counts, grid engagement metrics, and reel cover images. |
| 2 | `collector/` | `npm run batch-progress` | Optionally checks progress from a second terminal while the batch runs. |
| 3 | `collector/` | `npm run sync` | Updates the shared `data/` folder after the batch finishes. Keep the profiles in `profiles/batch.md` through this step. |
| 4 | `website/` | `npm run sync` | Refreshes the website snapshot and builds the site. Wait for the `Built …` message. |
| 5 | `website/` | `npm run serve` | Opens the local preview after the build. If the server is already running, refresh the browser. |

Commit after any completed stage. To publish the updated site, commit `website/snapshot/` and push to `main` for Vercel to deploy.

### Android capture and review

The recommended workflow is:

1. Capture profiles and reel details with the Android app, or collect them with the desktop collector.
2. Copy the phone workspace and preview/apply its validated import into the shared database and collector.
3. Use the local collector to review records and collect remaining profile fields, reel URLs, or reel details.
4. Review saved JSON, CSV, HTML reports, progress, failures, and history in the local Collector UI.
5. Refresh the public snapshot and build the Vercel showcase when a new set of records is ready to publish.

The public showcase focuses on collected reel research. Profile post counts remain useful profile-level metadata, but individual post details and post-like totals are not part of the public analysis. Reel likes, comments, and views are collected when Instagram exposes them.

## 1. Capture profiles on Android

In Android 3.2.0, connect the exact `Documents/dedgram` folder, use username or profile URL search and date-added sorting, then select profiles and choose **Run analysis**. The default list shows incomplete profiles newest first. Each run captures missing profile details and resumes reel collection from the selected profile’s Reels tab. Enable the temporary accessibility session when prompted. Capture stops when you leave Instagram, lock the phone, press Stop, or reach 30 minutes. Verify capture is OFF before using payment apps; see the [Google Pay compatibility issue](app/issues/2026-10-31-google-pay-payments-blocked/README.md).

The phone's durable workspace uses one profile document and one reel document per account:

```text
Documents/dedgram/
  profiles/profile-<username>.json
  reels/reels-<username>.json
  system/pipeline-ready.json
  unattributed/reels.json             # when unattributed captures exist
```

Records preserve profile fields, embedded avatars, reel captions and metrics, source observations, errors, and unfinished checkpoints. Account analysis can discover reel URLs directly through Share → Copy link without a desktop URL inventory. A rerun reuses verified complete reel captures and retries missing or partial ones. After a saved-block verification mismatch, the next run verifies saved reels one URL at a time. See [`app/README.md`](app/README.md) for current actions, resume verification and historical formats.

## 2. Bring phone data into the repository

Phone imports are explicit. Copy the full `Documents/dedgram` workspace, or copy only the matching profile and reel files for the accounts you want to import into their original subfolders. Preview and apply from the repository root.

```sh
node collector/scripts/import-android-data.mjs --source=/path/to/dedgram
node collector/scripts/import-android-data.mjs --source=/path/to/dedgram --apply
```

The importer validates identities and checkpoints, records SHA-256 hashes and retains only changed, deduplicated source files under `collector/data/imports/android/`, and updates `data/dedgram-catalog.json`, `data/database/profiles/index.json`, database profile/reel mirrors, and collector records and reports. Before/after snapshots preserve changed collector records. Reimporting the same export is a no-op. Unlinked attempts stay represented in the import manifest. Failed caption and detail captures with verified URLs are preserved as partial raw evidence.

[`phone data record.md`](phone%20data%20record.md) records dated audits and imports. The December 13 `clipper_ceater` import added 103 reel captures from a verified phone scan. The collector subsequently confirmed the missing like count and archived four older URLs after the user confirmed they were unavailable. The merged inventory keeps both the verified current reels and the historical records. The website requires a separate snapshot refresh.

## 3. Use the collector locally

From the collector directory:

```powershell
cd collector
npm install
npx playwright install chromium
npm run ui
```

Open `http://127.0.0.1:5174/`.

The collector provides:

- Profile-level details, including bio, followers, following, country, join information, and the exact visible post count when available.
- Reel URL discovery, which scrolls the profile’s Reels grid and saves a finalized reel count only after the scan reaches a stable end.
- Reel-level detail collection, including dates, captions, hashtags, likes, comments, views, thumbnails, and source evidence when available.
- Individual profile-page reruns for profile details, reel URL discovery, reel details, or the complete profile/reel workflow.
- Filters for profiles missing profile data, missing reel counts, incomplete reel details, and failed or blocked runs.
- Live stage progress, current field/item information, remaining work, errors, and review states.
- Local profile reports, CSV exports, JSON records, and history snapshots.

The main collection order is:

```text
profile details → reel URLs and count → reel details
```

The local UI supports profile-only, reel-grid-only, reel-details-only, reels-only, depth-first, and breadth-first strategies. The post count is collected as a profile header value for ordering and context; post-level detail collection is not part of the current public analysis scope.

### Collector commands

```powershell
cd collector
npm run ui                 # local workspace at http://127.0.0.1:5174/
npm run login              # sign in through a persistent Chromium session
npm run import-firefox    # optionally import Instagram cookies from Firefox
npm run collect            # command-line collection for the default target
npm run status             # inspect one target’s saved state
npm run report             # regenerate its local report
npm test                   # run parser and browser-adapter tests
```

Useful command-line flags include `--username=NAME`, `--headless`, `--profile-only`, `--reel-grid-only`, `--reels-only`, `--skip-profile`, `--refresh`, and `--limit=N`. Credentials in `collector/.auth/` are ignored and must not be committed.

### Collector data model

Each profile directory under `collector/data/<username>/` contains:

| File | Purpose |
| --- | --- |
| `profile.json` | Profile fields, raw profile evidence, exact-count evidence, issues, and timestamps. |
| `discovery.json` | Separate post/reel URL inventories, grid completeness, reel-grid view labels, and scan errors. |
| `items.json` | Saved item details, field sources, missing fields, retry state, and raw page evidence. Current public analysis uses reel items. |
| `run.json` | Current/last stage, status, progress, current URL, errors, and collection scope. |
| `profile.csv` | Flat profile export. |
| `items.csv` | Flat item export with displayed labels and manual-review reasons. |
| `report.html` | Standalone local report for manual review. |
| `history/<timestamp>-<phase>-<id>/` | Immutable before/after snapshots for reruns. |

Reruns merge new information into the current record without deleting older valid values. Before/after history snapshots preserve the state across repeated runs, including failed or blocked reruns. Missing fields remain `null` and are recorded with reasons rather than being converted to zero. Instagram’s abbreviated `K` and `M` labels are preserved; numeric conversions are marked approximate where the source label was abbreviated.

## 4. Public Vercel showcase

The public site is built from [`website/snapshot/`](website/snapshot/), not directly from a live collector process. It contains a curated public snapshot of profile records, reel records, account outcomes excluded after initial collection, thumbnails, reports, and aggregate statistics.

Live site: [dedgram.vercel.app](https://dedgram.vercel.app/)

Current routes:

- `/` — public Overview, framed around “How dead is the internet? One reel at a time.”
- `/profiles/` — public profile catalog and future-candidate directory.
- `/profiles/<username>/` — individual published profile record.
- `/overview/` — compatibility alias for the Overview.

The Overview leads with published profiles and shows completed analysis among available accounts, reel and engagement totals, profile performance, and the ten most-viewed reels. Geography reports how many profiles contributed to each selected metric. Activity shows daily reel counts, monthly profile creation, and daily reels per posting profile. The reel timeline uses saved calendar dates and day-level estimates from relative or yearless posting labels. The original labels remain in the source records.

Engagement totals display compact values with full numbers in their tooltips. On mobile, summary cards reveal their descriptions on tap. The Profiles page puts future candidates behind a disclosure.

To refresh and build the showcase after new collector outputs are ready:

```powershell
cd website
npm install
npm run sync          # sync published data and build dist
npm run build         # build only from the committed snapshot
npm run serve         # local preview; prints the available localhost URL
```

For an offline refresh, run `node scripts/sync.mjs --offline` from `website`, then `npm run build`. The preview command requires Python 3 and selects an available port starting at 3000 on Windows, macOS and Linux.

`website/snapshot/` is the source committed for publication. A local refresh or commit does not update the live site until the deployment workflow receives it. `website/dist/` is generated output. The root `vercel.json` runs the website build for Vercel. No Instagram login, browser session, database connection, or server function is used by the public site.

See [`website/README.md`](website/README.md) for the publication list, snapshot rules, thumbnail handling, and deployment details.

## Retired workflows

The former React/Vite dashboard and Firefox extension have been removed. Current desktop analysis runs through `collector`, while direct phone capture runs through the Android app in `app/`.

## Privacy and operational boundaries

- Android reads the visible Instagram accessibility tree during a bounded, user-started capture session.
- The collector reads visible Instagram pages through a local browser session and does not use undocumented Instagram endpoints or bypass login, checkpoints, consent screens, rate limits, or age restrictions.
- Browser credentials, authentication profiles, and temporary screenshots are ignored and must not be committed.
- Public Vercel files are static snapshots. They contain only the records intentionally copied into `website/snapshot/`.
- Instagram’s UI and labels can change. When identity, counts, or item fields cannot be verified, the collectors preserve the issue instead of guessing.

## Android development

Requirements: JDK 17, Android SDK platform 36, and Build Tools 36.

```powershell
cd app
.\gradlew.bat :app:testDebugUnitTest
.\gradlew.bat :app:assembleDebug
.\gradlew.bat :app:assemblePreview
.\gradlew.bat :app:assembleRelease
```

On Linux/macOS, use `bash gradlew` instead of `.\gradlew.bat` in these commands.

Build outputs are written under `app/app/build/outputs/apk/`. The optimized preview build uses R8/resource shrinking and the persistent project-local `app/app/debug.keystore` for device testing; it also synchronizes the installable artifact to [`app/dedgram.apk`](app/dedgram.apk). Keep that keystore backed up and never regenerate it: the same certificate is required for every in-place update. Detailed instructions are in [`app/README.md`](app/README.md).

Optimized APKs are the default delivery format for Android projects in this repository: artifact builds must enable R8 code shrinking and resource shrinking. Debug builds are reserved for development and tests; installable and shared APKs should come from an optimized preview or release variant.

## Repository conventions

- Keep source records and generated public snapshots separate.
- Prefer additive history snapshots over destructive overwrites when rerunning a profile.
- Review `run.json`, `discovery.json`, and `items.json` before publishing new records.
- Commit the data and code changes that are intended to become part of the public snapshot; do not commit browser credentials or temporary files.
- Update the folder-specific README when a tool’s behavior changes substantially, then update this root README if the project workflow or ownership changes.

## Saved command logs

Every npm script in `collector/` and `website/` saves a separate run history under the repository's `.logs/collector/` or `.logs/website/` directory. These folders are Git-ignored. The terminal prints the log path at startup.

Each run creates a timestamped `.jsonl` transcript of stdout, stderr, and progress messages, plus a `.json` summary with the script, working directory, start/end times, duration, exit code, and completion/failure/interruption status. Runs print a heartbeat every 15 seconds, including elapsed time and time since the last output. Heartbeats indicate that the command is still running, not that a particular operation has completed. Concurrent runs have distinct filenames.

Profile/reel identifiers and outcomes printed by collection are retained, including warnings about unavailable profiles and incomplete grids. Batch cover collection also reports each newly saved reel cover. Existing structured collector records (`run.json`, discovery, items, covers, and history) remain the source for saved collection state; command logs preserve the output produced during that run, rather than independently verifying whether a profile was deleted.

Cookie/token/password fields and URL query strings are redacted from captured output. Logs remain local and can contain profile data. They accumulate until you remove them. Only runs started after this change are logged; direct `node` invocations bypass the npm logger. If the process is force-killed or the machine loses power, its summary may remain `running` without an end time; the saved transcript is still available.
