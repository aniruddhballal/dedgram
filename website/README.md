# dedgram atlas public preview

A static, self-contained Vercel site. It publishes an overall snapshot, full reel pages, profile-level pages with saved reel observations, and records excluded after initial collection for usernames that became unavailable, age-restricted, or falsely identified. An unavailable username may represent either a deleted account or a username change; the evidence and timestamps are preserved without claiming which occurred. The public Profiles view emphasizes saved data and keeps future collection candidates behind an explicit disclosure. Partial reel coverage and pending reel-detail analysis are called out on the affected profile pages. No Instagram login, collector process, database, or server function is needed to serve it.

## Deploy on Vercel

Import this repository as a Vercel project and set **Root Directory** to `website`. The included `vercel.json` runs `npm run build` and serves `dist`. No environment variables are required. The deployment opens on the public overview at `/`; the profile directory is at `/profiles/`, and each published record has its own `/profiles/<username>/` page. `/overview/` remains available as a compatibility alias.

The committed `snapshot/` directory is the complete input for the Vercel build. The site serves the original profile, discovery, item, and run JSON files, CSV exports, and HTML collector reports under `/downloads/<profile>/`. It also includes local copies of available profile and reel thumbnails so signed Instagram image URLs do not determine whether the site renders.

## Update the snapshot

From this folder, run:

```powershell
npm run sync
npm run deduplicate-cover
npm run build
```

`npm run sync` copies the current catalog and saved collector outputs into `snapshot/` and updates account exclusion records and thumbnails. It does not build the site. Run `npm run deduplicate-cover` to prepare images and reuse counts, then `npm run build` to generate the static site in `dist/` from the snapshot. To publish the refreshed snapshot, commit it and push to the Vercel deployment branch.

The overview keeps previously discovered reel URLs, saved analyses, and observed countries when later scans expose less data. Engagement totals use the highest saved count per reel and metric. Completed Analysis counts profiles that completed a verified reel inventory at least once. Profile pages still use the current verified inventory to show pending work.

For a local preview after building, run `npm run serve`. The Node launcher finds Python 3 (`py`, `python`, or `python3` on Windows; `python3` or `python` on Linux/macOS), then serves `dist` on localhost. It tries ports 3000 through 3100 and prints the chosen URL, so an occupied port does not require stopping another application. Ctrl+C stops the preview.

To sync using saved data and images without contacting Instagram, run `npm run sync -- --offline`. Offline sync copies locally saved profile avatars and preserves existing reel thumbnails. Profiles with only header details show reel discovery as not started; interrupted grids show their partial URL inventory without claiming a verified final reel count. The December 13 snapshot has 302 published records from 308 indexed profiles, including 272 available profiles, seven unavailable accounts with retained historical metrics, and 23 excluded records. Historical metrics for the seven retained profiles continue to contribute to engagement totals.

The Profiles page shows published accounts, with uncollected candidates available through a disclosure. Full reel pages support searches by shortcode or caption and sorting by views. Profile-level pages show saved reel observations in a table. On mobile, long tables start with five rows and offer an option to show all rows.

To add a profile or promote one from observations to a full reel page, update both publication lists in [`scripts/sync.mjs`](scripts/sync.mjs) and [`scripts/build-multi.mjs`](scripts/build-multi.mjs), then sync and check its generated page. For example, `clipper_ceater` has 103 reels verified in the current grid and four archived URLs retained in its public record.

Reel dates use the same parser in the collector and website. Saved metadata or a saved availability observation for the same reel fills a missing date without another request. Manually verified dates take priority, and calendar dates remain at day precision. From the repository root, `node collector/scripts/reconcile-reel-dates.mjs` repairs existing collector records and matching website snapshots using only saved evidence; it does not contact Instagram.

Website values are saved observations, not live counters. Sync fills missing fields from tracked collector history and the previous website snapshot, preserving source and observation time. Reel-grid views are displayed on profile pages and included in engagement totals even before reel-detail collection. Missing values stay unknown; saved zero values stay zero. Explicitly invalidated or corrected metric values are never restored from older snapshots. A reel whose unexposed metrics have been resolved with explicit visibility evidence or user assessment is marked `metrics_unavailable` and is not retried solely for those fields. Source JSON, CSV downloads, reports, and the public pages use the retained observations consistently.

Access restrictions and uncertain extraction are counted separately as review work; readable content alone does not prove that missing metrics are hidden.

The Overview headline counts published profiles, and **Completed analysis** is measured among available profiles. **Reels analyzed** includes complete and resolved reel records. The Profile performance table includes saved reel URL coverage and engagement by account. Mobile shows the summary cards in a grid; tapping a card switches between its value and description. The Top Reels table ranks saved views, shows cover images and reel details where available, and records when a reel or its profile is unavailable.

## Temporal and geographic coverage

The timeline counts each reel once when it has a saved calendar date or an interpretable date label. It estimates relative labels from their observation timestamp and assigns the observation year to day-and-month labels. Source records preserve their original labels and precision. **Reels posted** uses daily buckets and shows how many distinct profiles posted on the selected day. **Profiles created** treats Instagram join dates as month and year. **Reels / profile** divides each day’s reel count by its distinct posting profiles and plots days with posts. The top-right count follows the selected view. Move across the chart, tap, or use the arrow keys to inspect the nearest plotted point.

The country map groups profiles by their saved account country. The count next to the selected metric covers every country in the analysis. Engagement averages divide by profiles with a saved value for that metric, including recorded zeroes. The top-seven ranking shows the corresponding profile count in parentheses for engagement metrics. On phones, the map appears above the ranking; tap a country for its value and use the zoom controls to inspect it.

### Deduplicate covers and prepare reuse counts

After syncing, run `npm run deduplicate-cover`, then `npm run build`. Deduplication removes only byte-identical JPEG copies from `snapshot/media/`, including duplicate profile photos. Collector files remain untouched. Visually similar images remain separate.

Commit the updated snapshot, including image deletions and `media-aliases.json`, `cover-fingerprints.json`, and `cover-analysis.json`. The alias map preserves each reel's original image reference; reuse counts still count reels and distinct profiles rather than physical files. Builds read the saved analysis and never recalculate image similarity. A build without prepared analysis stops with instructions to run the command.

Fingerprints are cached by image content, so unchanged images do not need decoding again. Sync restores logical image filenames before refreshing images and invalidates the saved analysis. Run deduplication again after each sync. The command also works repeatedly without syncing. It does not rewrite an existing `dist/`; run the build to regenerate deployment files.

## Saved command logs

Every npm script in `collector/` and `website/` saves a separate run history under the repository's `.logs/collector/` or `.logs/website/` directory. These folders are Git-ignored. The terminal prints the log path at startup.

Each run creates a timestamped `.jsonl` transcript of stdout, stderr, and progress messages, plus a `.json` summary with the script, working directory, start/end times, duration, exit code, and completion/failure/interruption status. Runs print a heartbeat every 15 seconds, including elapsed time and time since the last output. Heartbeats indicate that the command is still running, not that a particular operation has completed. Concurrent runs have distinct filenames.

Profile/reel identifiers and outcomes printed by collection are retained, including warnings about unavailable profiles and incomplete grids. Batch cover collection also reports each newly saved reel cover. Existing structured collector records (`run.json`, discovery, items, covers, and history) remain the source for saved collection state; command logs preserve the output produced during that run, rather than independently verifying whether a profile was deleted.

Cookie/token/password fields and URL query strings are redacted from captured output. Logs remain local and can contain profile data. They accumulate until you remove them. Only runs started after this change are logged; direct `node` invocations bypass the npm logger. If the process is force-killed or the machine loses power, its summary may remain `running` without an end time; the saved transcript is still available.
