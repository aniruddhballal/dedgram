# Instagram collector and local workspace

## Import reel exports from Desktop

Copy mobile `reels-<username>.json` exports onto your Desktop, then run from `collector/`:

```sh
npm run app-data
```

This imports all matching files directly on the Desktop, independently of `profiles/batch.md`. It updates collector reel records, reports, shared database mirrors, and import metadata. Each account must already have saved collector profile details. New reel URLs are merged into its inventory; existing observations and newer data are preserved. A reel-only export cannot establish that the phone reached the end of the grid.

Original exports are archived byte for byte with SHA-256 hashes under `collector/data/imports/android/`, alongside before/after collector snapshots. Desktop files stay in place. Unchanged exports make no changes on subsequent runs. All matched exports are validated before repository files are written; a malformed export or an account without saved profile details stops the import with an error.

To preview or use another export folder:

```sh
npm run app-data -- --dry-run
npm run app-data -- --source=/path/to/exports
```

Refresh the website separately after importing.

## Import the current phone data layout

Copy `Documents/dedgram` from the phone. For a single-account import, copy its matching files into `profiles/` and `reels/` inside a temporary export folder. Preview and apply from the repository root.

```sh
node collector/scripts/import-android-data.mjs --source=/path/to/dedgram
node collector/scripts/import-android-data.mjs --source=/path/to/dedgram --apply
```

This supports the current `profiles/profile-*.json` and `reels/reels-*.json` folders. It validates every account, reel URL and capture checkpoint before writing. New profiles and reel URLs do not require an existing desktop inventory. It updates the shared catalog/index, database profile/reel mirrors, collector records, CSV/HTML reports and database import metadata. Complete source hashes and an import manifest are recorded under `collector/data/imports/android/`; only source files belonging to changed profiles are retained there, with byte-identical files deduplicated across imports. Before/after snapshots preserve affected collector records.

Newer observations replace older ones without discarding valid existing fields or historical reel URLs. Unknown account totals remain unknown; a saved count or stale running checkpoint cannot establish scan completion. Native partial fields remain partial even when the collector's core metrics are present. Reimporting the same snapshot is a no-op. The import is local and does not scrape Instagram, modify the phone, or publish the website.

Verified-URL captures can still have failed caption or navigation/detail extraction. For split-layout partial records, matching Share/Copy link evidence permits preserving the record under `raw.android_capture`, while leaving its status partial. Uncertain text such as "Create a reel" and metrics from an unverified detail panel are not promoted; valid previous captions and metrics remain. Missing or invalid URL-verification evidence still rejects that partial record. Unlinked capture attempts are archived without assigning a reel URL.

See [phone data audits](../phone%20data%20record.md), [database import metadata](../data/database/meta.json), and the individual import manifests for dated receipts. Extraction, repository import, and website refresh are separate steps. A verified phone scan can contain fewer reels than the merged desktop and phone inventory. Preserve older URLs and their metrics, and archive individual records when removal has been confirmed. The December 13 `clipper_ceater` import is an example with 103 current reels and four subsequently archived URLs.

## Import legacy combined Android reel files

Copy `Documents/dedgram/reels.json` and `pending_reels.json` from the phone into a local folder, then preview the offline merge from the repository root:

```powershell
node collector/scripts/import-android-reels.mjs --source="C:\path\to\phone-export"
node collector/scripts/import-android-reels.mjs --source="C:\path\to\phone-export" --apply
```

The importer requires a unique saved shortcode match in reel records or the confirmed grid, matching phone checkpoint/time and verified account/caption evidence. For profiles with only a grid, it initializes pending records before attaching the captures. Failed queue attempts import their diagnostic without attributing the unrelated screen's metrics. Uncheckpointed/unlinked phone records remain in the archived export without attribution. It updates the active `collector/data/<profile>/items.json` records, refreshes run status and reports, and saves original phone documents plus a manifest under `collector/data/imports/android/`. Before/after profile snapshots preserve the previous data. Reimporting identical captures makes no changes. No Instagram requests are made and website publication files are not updated.

Native metric-availability evidence can resolve missing counts without inventing zeroes. Valid older observations remain when a phone field fails, with metric observation times retained. Established dates remain canonical; yearless or relative phone labels, observation time and timezone are kept separately. A verified expanded-caption posting label counts as captured date evidence even when the source leaves the calendar day unknown. The website can use it to estimate a day for its timeline while the collector retains the original label and precision. CSV/report exports show that observed label and retain its observation metadata. A changed displayed owner is recorded on the matching reel without moving or renaming the entire profile catalog.

This is an independent collector. `targets.json` supplies `edlt.shox` as the default candidate. Pass `--username=NAME` to collect another account from `../data/database/profiles/index.json`. It reads the shared catalog, writes active analysis records under `collector/data/`, and mirrors confirmed username migrations into the shared data store.

The collector uses free, local Playwright Chromium automation. It reads visible Instagram pages, finds post and reel links from the profile grids, then opens each item by its canonical URL. It saves after each discovery update and each item, so interrupted runs can resume. It does not use undocumented Instagram endpoints or bypass login, checkpoints, or rate limits.

## Setup

From this folder:

```powershell
npm install
npx playwright install chromium
```

To reuse an Instagram session already open in Firefox on this computer:

```powershell
npm run import-firefox
```

This reads **only Instagram cookies** from the single Firefox `default-release` profile and imports them into the ignored `.auth/browser/` directory. The command prints the number of cookies, never their values. If there are multiple Firefox profiles, run `node src/cli.mjs import-firefox --profile="C:\path\to\Firefox\Profiles\your.default-release"`. Python 3 is needed for this optional import; the collector checks `DEDGRAM_PYTHON`, the repository `.venv`, `python3`, and `python` in that order.

The Firefox import clears stale Instagram cookies from the collector’s Chromium session before installing the imported cookies. It checks an authenticated Instagram account page and reports failure if redirected to login or a security checkpoint. If the import fails, run `npm run login`, sign in in the opened Chromium window, and close it. Session files in `.auth/` contain credentials and are gitignored.

## Collect and review

To use the new local workspace, start it from this folder:

```powershell
npm run ui
```

Open `http://127.0.0.1:5174/`. The Collection page lists every account in the existing profile index. Select accounts and choose a strategy:

| Strategy | Order |
| --- | --- |
| Profile details only | Save account fields and Instagram's exact header post count, then count the reel grid; no individual item pages. |
| Profile + reels, depth first | Profile then reels for account A, then account B, and so on. This also handles a single account. |
| Profile + reels, breadth first | Profile stage for every selected account, then reel stage for every account. |
| Reels only | Reel stage for accounts with saved profile details; no profile refresh. |

Each profile card also has **Run profile + reels** for an immediate single-account depth-first run. Use the **Profile details ready** filter with **Select visible** to assemble a reels-only set. A profile is ready when its header fields include an exact post count and its reel grid scan finishes; incomplete captures are flagged for review. The queue shows completed profile and reel stages, the current account's post and reel counts, review counts, and recent activity. **Stop after current stage** lets the current stage finish before the queue stops. A later run reuses saved grids and items, retrying incomplete items. Keep this terminal open while a batch is running.

Open `http://127.0.0.1:5174/profiles/edlt.shox` for a profile report with its fields, grid counts, reel inventory, missing-field reasons, and a link to the original standalone HTML report. If an account changes usernames, its current username becomes the canonical profile URL and the former username remains a redirect and record key so historical files and links stay intact. Open `http://127.0.0.1:5174/summary` for totals and rankings across collected accounts. Aggregate totals based on Instagram's `K` and `M` labels are estimates; per-reel values keep the displayed labels. Individual post details remain a later stage. Collected data in `collector/data/` is tracked by Git; browser credentials in `.auth/` and temporary UI screenshots remain ignored.

The command-line collector is also available:

Missing numbers are not proof of hidden metrics. Automatic `metrics_unavailable` resolution requires two stable reads of the target reel, no access barrier, and explicit hidden-count or disabled-comments evidence associated with each missing control. A direct user assessment can also resolve unavailable metrics. Otherwise the record remains partial/reviewable, including unknown selectors, unstable readings, login, age restrictions, and sensitive-content gates. Safe ordinary sensitive-content view/continue buttons may be clicked at most twice; age confirmation, login and security checkpoints require manual handling. Age-restricted reels are not counted as resolved. Saved values remain intact throughout.

During an already loaded reel-grid scan, an HTTP 429 triggers a 5–10 second pause followed by another downward scroll, with at most three recovery attempts per account scan. Saved URLs survive each pause. New reel URLs must appear before the scan can be considered recovered; persistent limits or stalled recovery leave the inventory incomplete and stop the batch before another account or reel-detail stage. A server `Retry-After` longer than ten seconds stops short recovery rather than retrying early. The console and saved discovery/progress records show recovery waits and the failing request URL when available. Profile capture, initial grid-page navigation failures, post grids, and individual reel-detail requests still stop on the first 429. This policy does not reload a failed grid page or change browser sessions.

On a reel-grid rate-limit failure, collection stops and saves the failure, but leaves the browser and its loaded tab open at the current scroll position for manual inspection. Reel-grid scans use a visible browser even when `--headless` was supplied. No automatic collection continues in the preserved tab. Close that browser manually before starting another run; the UI blocks another batch while its preserved browser is open. Initial grid-page 429 failures also preserve their tab, although no grid may have loaded. Profile capture and individual reel-detail failures retain their normal browser cleanup.

For an experimental bottom-up inventory, use `node src/cli.mjs collect --username=NAME --reel-grid-only --bottom-up`. It first scrolls down without extracting reel URLs, confirms a stable end, then extracts URLs while scrolling upward to the top. This still loads Instagram's grid pages during the downward phase and can hit the same rate limits before any new URLs are collected. Previously saved URLs remain preserved if the downward phase fails.

```powershell
npm run collect
npm run status
npm run report
```

Run `npm run batch` from `collector/` to collect profile details, reel-grid data, and reel covers for the profiles listed in [`profiles/batch.md`](../profiles/batch.md). Each account completes profile/grid collection followed by cover collection before the next account starts. Unavailable accounts skip covers; other failures stop the batch. In another terminal, run `npm run batch-progress` to see the saved batch counts and current profile. From the repository root, use `npm --prefix collector run batch-progress`.

Run `npm run sync` from `collector/`, or `npm --prefix collector run sync` from the repository root, to update the shared `data/` records for profiles currently listed in `profiles/batch.md`. Profiles without a saved collector record are reported as skipped. Running it again with the same saved data leaves the database files and sync timestamp unchanged.

`collect` opens a visible browser. Use `node src/cli.mjs collect --headless` to run in the background. Add `--username=NAME` for another catalog account. `--profile-only` saves account fields and Instagram's exact post count, then reads reel URLs, views, likes and comments from the grid as they are available. The scan verifies the total at the end of the grid and does not open individual reels. It keeps Instagram's displayed precision and makes one engagement scan of previously completed grids when they lack that scan record. `--reels-only --skip-profile` uses saved profile fields and the reel grid to scan reels only. `--reels-only` alone refreshes the profile as well. A normal rerun skips grids marked complete and items with complete details, while retrying partial or failed items. Use `--refresh` to rescan grids and refresh items. `--limit=N` limits item detail attempts for a small test; discovery still runs.

Outputs are under tracked `data/edlt.shox/`:

| File | Contents |
| --- | --- |
| `profile.json` | Profile header counts, bio, About this account fields when visible, raw evidence, issues. |
| `discovery.json` | Separate post and reel URL lists, grid view labels, grid engagement with displayed precision, completeness and errors. |
| `items.json` | Item details, field sources, missing fields, retry state and raw evidence. |
| `run.json` | Current or last run status and stage. |
| `items.csv` | Analysis friendly flat export. |
| `profile.csv` | One row of account fields, the exact Instagram post count, reel grid count, and count errors for analysis. |
| `report.html` | Standalone local review page. Open it directly in a browser. |
| `history/<timestamp>-<phase>-<id>/` | Immutable `before` and `after` snapshots of the profile, discovery, items, and run files for each rerun, plus a manifest summary. |

Each rerun keeps immutable before/after snapshots under `history/`, so the live JSON files remain the current merged view while the history preserves counts and fields over time. A failed or blocked rerun does not erase the previous profile snapshot; its after snapshot records the failure state alongside the preserved data.

If a profile changes its Instagram username, the catalog key remains the original research record while `profile.json` records the current URL, current username, and username history. Profile refreshes use that current URL. Marking the saved reel grid for refresh keeps the older reel URLs and details; the next reel-URL scan merges newly found links, and the reel-details stage skips already complete records so only pending or newly discovered reels are analyzed.

The profile page also has a username-change checker. It opens a saved reel, reads the poster username from the fresh reel page, and stores the evidence. When a mismatch is confirmed, the follow-up action fetches the current profile, records the migration, preserves the existing reel records, and marks the current reel grid for a new URL scan. The storage record remains attached to its research history; old usernames resolve as aliases instead of becoming a second profile.

Counts shown in Instagram as `K` or `M` are marked `approximate` and retain the original label. The HTML report shows the supplied view and like labels, including `K` or `M` when Instagram used them. `items.csv` keeps numeric estimates in `views` and `likes` and the supplied labels in `views_displayed` and `likes_displayed`. A grid refresh updates view labels in existing reel records and records when they were observed. A missing field is `null` and listed in `missing`; it is not turned into zero. A preview limited by a login wall is marked incomplete. Existing values survive a retry that temporarily cannot read the same field.

Instagram's header post count is used only when it is exact. A rounded label such as `2.9K` produces an error and a blank numeric count in `profile.csv`. The reel count is the number of unique `/reel/` links found after the grid scan reaches its end. If it stops early, the UI and HTML report show an error, `profile.csv` leaves the reel count blank and records the reason, and the partial links remain in `discovery.json` for a retry. The `/p/` link inventory remains a separate, optional post-level scan. Overview post and reel totals remain unavailable until every catalog profile has a verified source count.

When Instagram masks a reel's grid tile with a Sensitive Content overlay, the collector records that as `grid_views_issue`. Missing dates, likes, comments, or views get field-level reasons in `missing_reasons`; if the page gives no more specific clue, the reason names the sources checked. The report puts incomplete items and failed retries in a highlighted manual-review section with direct reel links, and `items.csv` includes the reasons in `manual_review_reason`. A blocked collection run is shown separately in the report.

For follower counts, the collector uses an exact number from the profile header's `title` attribute when Instagram provides one. It also records the displayed header and page metadata counts as evidence. When following counts disagree, it uses the current visible profile header and retains the metadata value in `count_evidence` for review.

## Verification

```powershell
npm test
```

The tests exercise count and metadata parsing plus the browser adapter against local HTML fixtures. Live Instagram content changes, so `run.json`, `discovery.json`, and `items.json` are the source of truth for what a real scan actually completed.

### Collect reel covers from the grid

Cover collection is included by default in `npm run batch`, using the same `profiles/batch.md` list. It visits each profile's Reels grid and saves reel URLs, cover URLs, and downloaded images in `collector/data/<username>/covers.json` and the adjacent `covers/` directory. Existing images are reused on reruns. Cover collection lives in the batch runner; there is no separate cover command or profile list.

For profiles already published on the site, run `npm run sync` from `website` to include those saved images in the website's Reused reel covers grid.

## Saved command logs

Every npm script in `collector/` and `website/` saves a separate run history under the repository's `.logs/collector/` or `.logs/website/` directory. These folders are Git-ignored. The terminal prints the log path at startup.

Each run creates a timestamped `.jsonl` transcript of stdout, stderr, and progress messages, plus a `.json` summary with the script, working directory, start/end times, duration, exit code, and completion/failure/interruption status. Runs print a heartbeat every 15 seconds, including elapsed time and time since the last output. Heartbeats indicate that the command is still running, not that a particular operation has completed. Concurrent runs have distinct filenames.

Profile/reel identifiers and outcomes printed by collection are retained, including warnings about unavailable profiles and incomplete grids. Batch cover collection also reports each newly saved reel cover. Existing structured collector records (`run.json`, discovery, items, covers, and history) remain the source for saved collection state; command logs preserve the output produced during that run, rather than independently verifying whether a profile was deleted.

Cookie/token/password fields and URL query strings are redacted from captured output. Logs remain local and can contain profile data. They accumulate until you remove them. Only runs started after this change are logged; direct `node` invocations bypass the npm logger. If the process is force-killed or the machine loses power, its summary may remain `running` without an end time; the saved transcript is still available.
