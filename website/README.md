# dedgram website

A static public snapshot of the research records at [dedgram.vercel.app](https://dedgram.vercel.app/). The site reads saved data and local images; it does not run collection, access Instagram, or query a backend database.

## Refresh, build, and review

First finish the collector workflow: put profiles in `profiles/batch.md`, run `npm run batch` from `collector/`, optionally import mobile reel details with `npm run app-data`, then run the collector's `npm run sync`. See the [root workflow](../README.md#current-workflow) and [collector README](../collector/README.md).

From `website/`, after installing dependencies:

```sh
npm run sync
npm run deduplicate-cover
npm run build
npm test
npm run serve
```

| Command | What it does |
| --- | --- |
| `npm run sync` | Refreshes `snapshot/` from the shared catalog/index and collector files, retaining historical observations and copying/downloading images. |
| `npm run deduplicate-cover` | Deduplicates identical reel JPEGs, caches fingerprints, and prepares saved cover-reuse analysis. |
| `npm run build` | Builds `dist/` from the prepared snapshot. |
| `npm test` | Tests coverage totals, dates, reel filters, and cover deduplication. |
| `npm run serve` | Serves the existing `dist/` through the Python preview server. |
| `npm run dev` | Builds the existing prepared snapshot and starts the alternate Node preview server. It does not sync or prepare cover analysis. |

Sync does **not** build. Each sync invalidates saved cover analysis, so run deduplication before building. Build stops with an instruction if that analysis is missing. Serve does not collect, sync, or rebuild.

The regular preview command requires Python 3. It tries localhost ports 3000–3100 and prints the selected URL. Check the overview, profile records, covers, tables, downloads, and mobile layout, then stop it with Ctrl+C. Review and commit the intended snapshot changes and push to the deployment branch.

To refresh without downloading from Instagram:

```sh
npm run sync -- --offline
npm run deduplicate-cover
npm run build
```

Offline sync copies saved avatars and covers and preserves existing snapshot images. It still updates the snapshot and requires prepared cover analysis afterward.

## Inputs and files

Website sync uses `data/database/profiles/index.json` to choose the published usernames. It reads their collector records from `collector/data/<username>/` and resolution details from shared profile records. It does not read the Markdown master list or batch list. A typo corrected only in Markdown does not rename the stored catalog key.

| Location | Role |
| --- | --- |
| `snapshot/index.json` | Public copy of the indexed research records. |
| `snapshot/<username>/` | Retained profile, discovery, items, run data, CSVs, and reports. |
| `snapshot/resolutions.json` | Saved account exclusion/resolution evidence. |
| `snapshot/media/` | Local avatars, reel thumbnails, and grid covers. |
| `snapshot/reel-covers.json` | Reel-grid cover references used in reuse analysis. |
| `snapshot/media-aliases.json` | Logical reel image names mapped to retained physical files. |
| `snapshot/cover-fingerprints.json` | Cached image fingerprints. |
| `snapshot/cover-analysis.json` | Prepared aliases and visual reuse groups consumed by build. |
| `src/` | Site styles, scripts, icons, and other source assets. |
| `lib/`, `test/` | Shared metric/date/text/image logic and its tests. |
| `dist/` | Generated deployment output. |

All indexed profiles appear in the public directory, including complete, partial, pending, and excluded records. Publication/rendering groups are still configured in `scripts/sync.mjs` and `scripts/build-multi.mjs`: full reel pages, profile-level records, excluded accounts, and unavailable accounts whose historical metrics are retained. Review both scripts when changing a record's presentation or exclusion policy. Adding an index entry alone does not guarantee that its required collector data exists; unexpected missing `profile.json` files stop sync.

## Pages and analysis

| Route | Contents |
| --- | --- |
| `/` | Overview with coverage, engagement, geographic/activity charts, repeated content, and top reels. |
| `/profiles/` | Searchable directory of every indexed profile and its saved collection status. |
| `/profiles/<username>/` | Profile details, reel observations or full reel cards, evidence notes, and available downloads. |
| `/overview/` | Compatibility route for the overview. |
| `/downloads/<username>/` | Public JSON, CSV, and standalone report exports where saved data is available. |

The overview distinguishes primary reel analysis from deep analysis. Primary analysis measures saved core engagement observations; deep analysis includes complete/resolved captures and retained prior analysis. A profile's completed-analysis history can remain recorded after a later interrupted scan. Pending work and partial current inventories remain visible on profile pages. Explicitly excluded accounts remain represented, and designated unavailable accounts retain saved historical metrics in totals.

The overview also includes profile performance, top viewed reels, country rankings/map controls, country changes, posting activity and join dates, common hashtags, bio/caption word frequencies, exact and similar text matches, saved profile photos, and reused reel covers. Word-frequency controls can omit filler words, links, mentions, and hashtags. Text-match groups use the saved 80% character-pair similarity threshold; this is a textual comparison, not proof of common ownership.

Profile pages distinguish saved header/grid data from deep reel analysis. Full reel pages support searching by shortcode/caption, sorting by views or date, and filtering complete, resolved, pending, or review records. Long observation tables on mobile initially show five rows with an option to expand. Missing/excluded data has evidence notes rather than invented values.

## Metric and coverage rules

Saved observations are not live counters. Sync merges current collector data with tracked collector history and the previous website snapshot. It preserves earlier valid values and observed countries, and retains the highest saved engagement observation per reel/metric. Explicit corrections or invalidations must not be restored from older snapshots. Downloads and reports are regenerated from retained observations.

Unknown counts remain unavailable; recorded zeroes remain zero. Instagram's abbreviated labels keep their source precision and approximation metadata. Grid engagement contributes to totals before individual reel-detail capture. Complete empty grids can establish zero totals; unfinished grids cannot establish a final reel count. Access restrictions and extraction failures remain review work; readable content alone does not prove that an absent metric is hidden.

Calendar dates retain their precision. Timeline estimates from relative labels use the observation timestamp; day/month labels use the observation year. Original labels stay in source records. The timeline counts each reel once, supports daily reels and monthly profile creation views, and computes daily reels per distinct posting profile. Hover/tap or arrow-key controls inspect chart points.

Country metrics use saved account countries and report the profile coverage for the selected value. Engagement averages include profiles with a saved metric value, including zeroes. Rankings show profile counts for engagement metrics. Summary values include full totals in tooltips; mobile summary cards can reveal their descriptions on tap.

## Cover preparation

Collector batch already saves grid covers. Website sync copies those images; deduplication works only on the snapshot and leaves collector files untouched.

Byte-identical **reel** JPEG copies can share one retained physical image. Profile photos are kept as separate files. Visually similar covers remain separate files but may be grouped in reuse analysis. Each reused-cover tile shows reel count and distinct profile count; expanding it links to the saved profiles using that cover.

Fingerprints are cached by image content. Builds read the prepared analysis rather than calculating image similarity again. Sync restores logical reel image names before refreshing them and invalidates analysis. Commit media additions/deletions together with `media-aliases.json`, `cover-fingerprints.json`, and `cover-analysis.json` so saved references stay consistent.

## Deployment

The committed `snapshot/` is the complete data input for deployment. With the Vercel project rooted at the repository root, `../vercel.json` installs website dependencies, runs the build, and serves `website/dist`. With a project rooted at `website/`, its own `vercel.json` builds and serves `dist`. No runtime environment variables or Instagram session are needed.

Pushing the updated snapshot to the connected deployment branch publishes it through Vercel. A local build or commit alone does not publish. Deployment builds do not run collection, snapshot sync, or cover preparation; prepare and commit those locally first.

## Logs

Npm scripts write ignored transcripts and run summaries under `.logs/website/` at the repository root, with periodic heartbeats for long commands. Run status and output help diagnose failures; the saved snapshot remains the source for public metrics. Keep credentials, browser profiles, temporary screenshots, and local logs out of commits.
