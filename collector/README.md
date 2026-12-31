# dedgram collector

The collector runs the desktop batch, imports mobile reel observations, and mirrors saved records into shared `data/`. It has no local UI. Review the saved JSON, CSV exports, standalone `report.html` files, and the built website.

## Setup and session recovery

From `collector/`, using Node.js 22 or newer:

```sh
npm install
npx playwright install chromium
```

Batch collection uses a persistent Chromium profile in `.auth/browser/`. If it is logged out, sign in to Instagram in Firefox and run:

```sh
npm run import-firefox
```

This reads only Instagram cookies, clears stale Instagram cookies in the collector browser, imports the Firefox session, and checks an authenticated page. Cookie values are not printed. Python 3 is required. If multiple Firefox profiles exist, specify one with `npm run import-firefox -- --profile=/path/to/firefox/profile`. `DEDGRAM_PYTHON` can select a Python interpreter. Close other collector browser operations before importing a session. Browser credentials are ignored by Git.

For a deliberate Firefox Instagram logout, `npm run clear-firefox` closes Firefox and deletes Instagram cookies from every Firefox profile listed in its standard `profiles.ini`. It creates no backup and leaves the collector's imported session unchanged. Sign in again in Firefox and rerun `npm run import-firefox` when you need to replace the collector session. This utility uses `python` on Windows and `python3` elsewhere.

## Everyday commands

| Command | Purpose |
| --- | --- |
| `npm run batch` | Collect profiles, reel grids, grid metrics, avatars, and reel covers from `profiles/batch.md`. |
| `npm run batch2` | Collect individual reel details for profiles in `profiles/batch2.md`. |
| `npm run batch-progress` | Read the current batch's saved progress from another terminal. |
| `npm run app-data` | Import mobile `reels-*.json` exports directly on the Desktop. |
| `npm run sync` | Mirror collector records for `profiles/batch.md` into shared `data/`. |
| `npm run import-firefox` | Restore the collector browser session from a signed-in Firefox profile. |
| `npm run check-availability` | Check `profiles/bots.md`, skip URLs already in `profiles/unavailable bots.md`, and append newly unavailable profiles. |
| `npm run check-deletion` | Read `profiles/unavailable bots.md` and check saved reel URLs to classify renamed or deleted profiles. |
| `npm run user-id` | Read `profiles/batch.md` and save verified numeric account IDs to `data/database/instagram-user-ids.json`. |
| `npm test` | Run the remaining collector tests. |

The former UI, login, single-target collect/status/report npm commands have been retired. The browser/parser/report engine remains in use by batch and imports. Standalone maintenance and compatibility scripts remain available; being outside the everyday flow does not make them disposable.

## Check availability, then deletion

Run these commands from `collector/`, in order:

```sh
npm run check-availability
# After reviewing profiles/unavailable bots.md:
npm run check-deletion
```

The availability check starts from `profiles/bots.md` minus URLs already in `profiles/unavailable bots.md`. The unavailable list can start empty; new unavailable URLs are appended without clearing existing entries. Neither command removes entries from the master list.

The deletion check uses only the unavailable list. For each profile it selects two distinct saved reel URLs from collector `items.json`, `discovery.json` (including historical grid items), and `covers.json`. If these do not supply two URLs, it falls back to the website snapshot and collector history. URL variants for the same reel count once; grid URLs do not require individual reel details to have been collected. Owner extraction first reads embedded media records matching the exact requested reel shortcode, excluding the logged-in viewer, commenters, and suggested reels; this works independently of caption language or whether the visible username has a normal link. A readable reel showing a different owner supplies the new username; a redirect to the old unavailable profile supplies deletion evidence. A reel redirecting to a different Instagram profile that shows the confirmed unavailable-page panel also supplies deletion evidence, including `__deleted__...` destinations. A readable different profile or a login/checkpoint destination remains inconclusive under this redirect rule. Under the configured deletion rule, two sampled reels that stay on their respective reel URLs and both show the confirmed unavailable-page panel also supply deletion evidence, even when HTTP status is 200. This signature requires the visible heading and explanatory message, the homepage recovery link, and no reel video or video metadata. A generic extraction error, login page, missing owner, or just one unavailable reel does not satisfy this new rule. Owner extraction reuses the already-open page instead of navigating a second time. It writes `profiles/username changed bots.md` (old URL, new URL, then a blank line), `profiles/deleted bots.md` (one URL per line), `profiles/username unchanged bots.md` (one URL per line when both sampled reels report the original owner), and `profiles/not sure id renamed or deleted bots.md` (one URL per line). An unchanged-owner result does not independently verify profile-page availability. Mixed original/new owners, only one readable original-owner reel, fewer than two saved reel URLs, or otherwise inconclusive evidence go into the not-sure list, and checking continues. After the browser starts, each run clears these four result files once, then appends each classification immediately before reporting it in the terminal. Completed results survive later errors or interruptions; a new run starts fresh. Individual reel navigation and owner-extraction failures are logged and checking continues; inconclusive results remain not sure. The command prints each selected reel and its saved source, reports specific uncertainty reasons, and saves the transcript under `.logs/collector/`. After a successful run, the four profile counts add up to the input list.

The former `check-unavailable` and `check-unavailability` command names have been replaced by these two explicit commands.

## Collect account IDs

From `collector/`, `npm run user-id` reads the same `profiles/batch.md` list as batch collection and visits each profile using the existing collector browser session. It extracts the numeric account ID from profile-page metadata, falling back to embedded user objects explicitly matching the observed username. Viewer IDs, reel IDs, mismatched profile metadata, and conflicting account IDs are not accepted. IDs are saved as strings to avoid numeric precision loss.

Results live in the shared registry `data/database/instagram-user-ids.json`, separately from profile snapshots that ordinary collection can replace. `profiles` contains the latest ID and observation history for each observed username. `attempts` records the latest outcome for each requested username, including failures and redirects. If a request lands on another username, its ID is stored under that observed username; it does not overwrite the old username's known ID or automatically establish a rename.

Every completed attempt is written atomically **before its progress message appears**, so earlier results survive an interruption. Repeated observations update timestamps; an ID change adds a historical observation. A failed request preserves previously known IDs. Missing IDs and unavailable profiles are reported and processing continues; login/checkpoint responses, HTTP 401/403/429, or the collector's rate-limit handler stop the batch after saving the failed attempt. A run with failures exits nonzero. Transcripts are saved under `.logs/collector/`.

This command does not change `batch.md`, run the normal collector batch, sync records, or deploy the website. The registry is created when the command first saves an attempt; review it as research data before committing it.

## Collect a batch

Put one Instagram profile URL per line in [`profiles/batch.md`](../profiles/batch.md), then run `npm run batch` from this folder. [`profiles/bots.md`](../profiles/bots.md) is the master list, not the batch input.

The batch registers new usernames in the shared catalog/index. For each account it collects profile header/About fields, the exact post count when readable, the avatar, and a verified reel-grid inventory with visible views, likes, and comments. Profile photos are downloaded as original square image bytes and saved with `profile-picture.json` provenance; rendered avatar screenshots are never used. Failed image downloads keep any existing cached photo. The same reel-grid scan downloads covers and saves them under that account; there is no second cover-only browser visit. Individual reel pages are not opened by the default batch; detailed captions and secondary metrics can come from mobile exports.

Every batch run refreshes profile fields and rescans the full reel grid, even when a previous scan was complete. This discovers new reel URLs and refreshes available grid views, likes and comments for older reels. Saved cover files are reused; only missing covers are downloaded. Existing detailed reel records are preserved; batch does not open individual reels to refresh their full details. `batch-progress` reports collection and final cover-file verification stages separately. The batch is complete for an account only after both stages succeed. Known unavailable-profile errors skip covers and allow the next account; other errors stop the batch. Check `run.json` and batch output before continuing after a failure.

Grid scans save partial inventories. During a loaded reel-grid scan, HTTP 429 recovery waits briefly and makes at most three recovery attempts; persistent limits stop collection. Profile requests and initial grid navigation retain their own failure handling. A partial grid is not a verified total. Batch collection runs headlessly; do not assume an interactive browser window is available to resolve a checkpoint.

The internal `src/collect.mjs` engine is called by batch with an explicit username. Its additional collection modes remain available for maintenance, but the supported default is `npm run batch`.

## Collect deep analysis

Put one Instagram profile URL per line in `profiles/batch2.md`, then run `npm run batch2` from `collector/`. Each profile must already have saved profile details, an exact post count and a complete reel grid from the initial batch.

This runs the existing Chromium detail collector headlessly for every unfinished reel. It attempts publication dates, complete captions (with derived hashtags and mentions), likes, comments, views, available shares/reshares, like-count visibility, thumbnail/video URLs and supporting capture evidence. Optional fields are not guaranteed to be available. Completed/resolved reels are skipped on subsequent runs; saved observations and history are preserved by the collection engine.

Profiles are processed sequentially. Completion requires a successful collector run and a completed or explicitly resolved detail record for every reel in the verified grid. Missing dates/counts or unresolved access issues remain incomplete. Errors, rate limits and partial results stop the batch after saving progress in `.auth/reel-detail-batch.json`; rerunning resumes unfinished work. Transcripts are saved under `.logs/collector/`. This command collects locally; syncing shared data and deploying the website remain separate steps.

## Import reel exports from Desktop

Copy mobile `reels-<username>.json` exports onto your Desktop, then run:

```sh
npm run app-data
```

All matching files directly on the Desktop are imported, independently of `batch.md`. Each account must already have saved collector profile details. The command validates all matching exports before writing, merges new reel URLs and captures, regenerates collector reports, and updates shared database mirrors and import metadata. Newer saved observations are preserved. Desktop files are left in place.

```sh
npm run app-data -- --dry-run
npm run app-data -- --source=/path/to/exports
```

An invalid export or missing collector profile stops the import with an error. A reel-only export does not establish that the phone reached the end of the grid. Existing verified desktop coverage can remain complete; newly discovered URLs outside that grid can leave coverage pending. Partial native captures remain partial, even if the core metrics are readable.

Changed imports archive original exports byte for byte with SHA-256 hashes under `data/imports/android/` in this collector folder, plus before/after snapshots for changed accounts. These are tracked research records and can add files to Git. Repeating an unchanged import makes no further data/history/archive changes. Npm run logs are separate, ignored files created on every invocation.

## Import a phone workspace

For urgent profile saves or a complete phone workspace, copy `Documents/dedgram` with its `profiles/` and `reels/` subfolders. From the repository root:

```sh
node collector/scripts/import-android-data.mjs --source=/path/to/dedgram
node collector/scripts/import-android-data.mjs --source=/path/to/dedgram --apply
```

The first command previews; `--apply` writes. Matching profile/reel files allow new accounts to be imported without a desktop inventory. A standalone reel export requires existing collector profile details. Identities, checkpoints, raw evidence, source hashes, and previous valid observations are retained. Failed details with verified reel URLs remain partial rather than promoting uncertain screen text to confirmed metrics.

## Sync shared data and publish

After batch collection and any phone imports, keep the accounts in `profiles/batch.md` and run `npm run sync` from `collector/`. This updates the shared profile/reel mirrors and import metadata for that list. Profiles without saved collector records are reported as skipped. Unchanged data does not rewrite the sync timestamp.

Then run from `website/`:

```sh
npm run sync
npm run build
npm test
npm run serve
```

Review the site and saved records, run collector tests, then commit and push the intended data/snapshot changes. Website sync uses the shared index rather than the batch Markdown list. See the [website README](../website/README.md) for metrics, coverage, and deployment.

## Saved records

Each `collector/data/<username>/` directory can contain:

| File | Contents |
| --- | --- |
| `profile.json` | Header/About fields, raw evidence, exact counts, timestamps, and issues. |
| `profile.jpg` | Cached profile photo. |
| `discovery.json` | Reel/post inventories, grid engagement labels, coverage, errors, and history. |
| `items.json` | Reel details, sources, missing-field reasons, and raw mobile/browser evidence. |
| `run.json` | Collection/import scope, stage, progress, errors, and timestamps. |
| `covers.json`, `covers/` | Reel URL/cover manifest and cached JPEGs. |
| `profile.csv`, `items.csv`, `report.html` | Exports for review without the old UI. |
| `history/` | Before/after collection and import snapshots. |

Missing metrics stay unknown; zeroes are preserved. Rounded labels retain their original text and approximation flag. A `metrics_unavailable` resolution requires saved visibility evidence or a direct assessment; login, age restrictions, and uncertain extraction are review work. Saved calendar dates remain distinct from relative/yearless phone labels and their observation times.

## Maintenance and compatibility tools

These are retained for targeted repair or older exports, not run automatically by the default flow. Read their source and inspect the resulting diff before using them.

| Script under `collector/scripts/` | Purpose |
| --- | --- |
| `cache-profile-photos.mjs` | Fill missing avatars using saved profile image URLs. |
| `cache-profile-photos-headless.mjs` | Fill missing avatars from profile pages through a headless browser. |
| `reconcile-reel-dates.mjs` | Repair collector and matching snapshot dates from saved evidence. |
| `repair-truncated-bios.mjs` | Repair saved bios from existing raw profile evidence. |
| `dedupe-android-archives.mjs` | Deduplicate archived import source files. |
| `import-android-profiles.mjs`, `import-android-reels.mjs` | Compatibility imports for older phone layouts. |
| `export-android-catalog.mjs`, `export-android-queue.mjs`, `merge-phone-catalog.mjs` | Compatibility catalog/queue exchange for phone workspaces. |

The saved-record username-change and reel-availability helpers are also retained for maintenance. Their former UI actions have been removed. Historical import receipts remain valid even when they refer to a retired UI or earlier command layout.

## Tests and logs

Run `npm test`. Tests cover parsing, local browser fixtures, engagement/access evidence, batch sequencing, and mobile imports. They do not collect from live Instagram. For a quick progress check, use `npm run batch-progress`.

Commands using `scripts/run-logged.mjs` write a transcript and summary under the repository's ignored `.logs/collector/` directory, with heartbeats for long runs. `clear-firefox` and `check-availability` run directly without that wrapper. Logs preserve output and exit status; structured records remain the evidence for actual collection outcomes. Credentials and local browser profiles must not be committed.
