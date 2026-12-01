# dedgram atlas public preview

A static, self-contained Vercel site. It publishes an overall snapshot, detailed pages for saved records, a profile-level record for `illmisguideyou`, and records excluded after initial collection for usernames that became unavailable, age-restricted, or falsely identified. An unavailable username may represent either a deleted account or a username change; the evidence and timestamps are preserved without claiming which occurred. The public Profiles view emphasizes saved data and keeps future collection candidates behind an explicit disclosure. Partial reel coverage and pending reel-detail analysis are called out on the affected profile pages. No Instagram login, collector process, database, or server function is needed to serve it.

## Deploy on Vercel

Import this repository as a Vercel project and set **Root Directory** to `website`. The included `vercel.json` runs `npm run build` and serves `dist`. No environment variables are required. The deployment opens on the public overview at `/`; the profile directory is at `/profiles/`, and each published record has its own `/profiles/<username>/` page. `/overview/` remains available as a compatibility alias.

The committed `snapshot/` directory is the complete input for the Vercel build. The site serves the original profile, discovery, item, and run JSON files, CSV exports, and HTML collector reports under `/downloads/<profile>/`. It also includes local copies of available profile and reel thumbnails so signed Instagram image URLs do not determine whether the site renders.

## Update the snapshot

From this folder, run:

```powershell
npm run refresh
```

`sync` copies the current catalog and the published collector outputs from the parent repository into `snapshot/`, records account outcomes excluded after initial collection from `data/database/profiles/`, and refreshes thumbnails. `build` generates the static `dist/` site solely from `snapshot/`. Commit the refreshed snapshot for publication through the Vercel deployment workflow. Refreshing, building or committing locally does not change the live deployment until those commits reach it.

For a local preview after building, run `npm run serve`. The Node launcher finds Python 3 (`py`, `python`, or `python3` on Windows; `python3` or `python` on Linux/macOS), then serves `dist` on localhost. It tries ports 3000 through 3100 and prints the chosen URL, so an occupied port does not require stopping another application. Ctrl+C stops the preview.

To sync using saved data and images without contacting Instagram, run `node scripts/sync.mjs --offline`, then `npm run build`. Offline sync copies locally saved profile avatars and preserves existing reel thumbnails. Profiles with only header details show reel discovery as not started; interrupted grids show their partial URL inventory without claiming a verified final reel count. The current publication lists include 243 published records from 244 indexed profiles: 213 active records, 7 unavailable accounts with saved metrics retained for historical analysis (`jellyfish.m3mes`, `prxctm0l`, `coopyyz`, `extreme_laugh_07`, `dank.meemz420`, `bollyxedit.7`, and `funny.exe07`), and 23 excluded records. An unavailable account with retained metrics stays in historical engagement totals while further collection and retries are stopped.

The public preview opens with aggregate profile and reel statistics, the currently published profile records, and records excluded after initial collection for unavailable, age-restricted, or falsely identified accounts. The Profiles page initially shows the published records; the remaining indexed candidates can be revealed from the future-candidates disclosure. `xcuse.fc` remains an indexed candidate with no captured profile details. The December 1 refresh includes 119 new phone reel captures; `mmk746072` has a verified complete scan. `oggy675908` retains 67 historical reel URLs with 38 captured details, and `lamjrftbl` retains partial coverage and failed detail observations as raw evidence.

Adding another profile requires extending the published profile list and checking its saved data before publishing it.

Reel dates use the same parser in the collector and website. Saved metadata or a saved availability observation for the same reel fills a missing date without another request. Manually verified dates take priority, and calendar dates remain at day precision. From the repository root, `node collector/scripts/reconcile-reel-dates.mjs` repairs existing collector records and matching website snapshots using only saved evidence; it does not contact Instagram.

Website values are saved observations, not live counters. Sync fills missing fields from tracked collector history and the previous website snapshot, preserving source and observation time. Reel-grid views are displayed on profile pages and included in engagement totals even before reel-detail collection. Missing values stay unknown; saved zero values stay zero. Explicitly invalidated or corrected metric values are never restored from older snapshots. A reel whose unexposed metrics have been resolved with explicit visibility evidence or user assessment is marked `metrics_unavailable` and is not retried solely for those fields. Source JSON, CSV downloads, reports, and the public pages use the retained observations consistently.

Access restrictions and uncertain extraction are counted separately as review work; readable content alone does not prove that missing metrics are hidden.

The Overview's saved-total cards and Profile performance footer summarize the same table population. They include total followers, profiles, posts, saved reel URLs, analyzed/resolved reels and reel engagement. Countries are distinct reported countries; join-date coverage counts saved join-date records. Missing fields do not become zeroes, and source precision is preserved in total tooltips. The analyzed numerator includes full records and resolved reels, while the global full-record statistic remains separate. Next to analyze counts distinct profiles with work remaining and excludes confirmed empty grids, completed/resolved profiles and stopped historical profiles.

## Temporal and geographic coverage

The temporal chart is rebuilt from the snapshot: reel posting volume uses complete records with accepted calendar dates, profile creation uses saved join months, and the average divides posting volume by profiles created in the same month. That average is not a cohort analysis of reels posted by those particular profiles. Relative and yearless posting labels remain in downloaded evidence and are not assigned invented calendar dates. The December 1 snapshot has 1,280 dated complete reels; none of its 119 newly imported phone captures adds an accepted calendar date.

The country map groups published profile observations by their saved account country and sums the available reel engagement for each group, including saved grid view evidence. Unknown country labels are excluded. Country totals are saved observations, not live geolocation. Historical reel URL inventories remain visible even when a newer phone export captures only part of them; missing detail rows appear as pending on full reel pages.
