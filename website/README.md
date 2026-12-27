# dedgram website

A static public snapshot of the research records at [dedgram.vercel.app](https://dedgram.vercel.app/). The site reads saved data and local images; it does not run collection, access Instagram, or query a backend database.

## Refresh, build, and review

First finish the collector workflow: put profiles in `profiles/batch.md`, run `npm run batch` from `collector/`, optionally import mobile reel details with `npm run app-data`, then run the collector's `npm run sync`. See the [root workflow](../README.md#current-workflow) and [collector README](../collector/README.md).

From `website/`, after installing dependencies:

```sh
npm run sync
npm run build
npm test
npm run serve
```

| Command | What it does |
| --- | --- |
| `npm run sync` | Incrementally refreshes `snapshot/` from the shared catalog/index and collector files, retaining historical observations and publishing completed manual cover references. |
| `npm run publish-covers` | Publishes one reference per completed manual collection and removes obsolete website covers. Sync already runs this publication step. |
| `npm run build` | Incrementally builds `dist/` from the prepared snapshot. |
| `npm run deploy` | Publishes the validated local build without rebuilding on Vercel. |
| `npm run deploy:check` | Validates and packages deployment output without uploading. |
| `npm test` | Tests coverage totals, dates, reel filters, manual cover publication, superalbum totals, and the analysis period. |
| `npm run covers` | Opens the resumable local cover matcher and album/superalbum organizer. |
| `npm run serve` | Serves the existing `dist/` through the Python preview server. |
| `npm run dev` | Builds the existing prepared snapshot and starts the alternate Node preview server. It does not sync or prepare cover analysis. |

Sync detects changed collector records and history, publishes completed manual cover collections, cleans obsolete cover copies, and prepares text analysis. Its progress states the reason a profile needs processing (missing baseline, changed sync code, source/snapshot changes, missing image, or explicit refresh). It does **not** build. Unchanged profiles and images are skipped. Build reuses unchanged profile pages, cached analysis and existing media copies; an unchanged build preserves `dist/`. Serve only previews the existing output.

The regular preview command requires Python 3. It tries localhost ports 3000–3100 and prints the selected URL. Check the overview, profile records, covers, tables, downloads, and mobile layout, then stop it with Ctrl+C. Review and commit the intended snapshot changes. Publish the reviewed local output with `npm run deploy`; pushing alone no longer publishes by default.

To refresh without downloading from Instagram:

```sh
npm run sync -- --offline
npm run build
```

Offline sync publishes completed manual reference covers from collector storage and cleans obsolete website covers. It also copies verified original avatar bytes. A legacy collector screenshot without matching original-image provenance is never copied over a website avatar. It prepares analysis automatically. No separate deduplication command is required.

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
| `.cache/cover-similarity.json` | Local-only matching-helper fingerprints; not website publication data. |
| `snapshot/manual-cover-publication.json` | Completed collection membership and validated reference image digests. |
| `snapshot/cover-collections.json` | Completed manual collections and shared reference mappings consumed by build. |
| `snapshot/analysis-period.json` | Project start and latest known local batch timestamp for the overview's analysis period. |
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

Beside **View all profiles**, the analysis period runs from the project's start on October 17, 2026 through the latest saved batch start date, with an inclusive calendar-day count in Asia/Kolkata. Sync reads `collector/.auth/profile-batch.json` and retains the published timestamp when local batch state is missing or older. This date does not establish that every account completed collection; the label is omitted when no valid batch date is available.

The **Superalbum totals** table includes assigned completed albums, drafts, and the active album. It counts distinct reel shortcodes and profiles per superalbum, sums saved likes, comments and views, and divides each engagement total by the distinct profile count for its average. Missing metrics are omitted from sums, so totals can be partial; albums without a superalbum are excluded. Rows initially sort by descending reel count. Click numeric column headings to sort and reverse the order; compact values expose full numbers on hover. Published cover collections also sort by descending reel count.

Profile pages distinguish saved header/grid data from deep reel analysis. Full reel pages support searching by shortcode/caption, sorting by views or date, and filtering complete, resolved, pending, or review records. Long observation tables on mobile initially show five rows with an option to expand. Missing/excluded data has evidence notes rather than invented values.

## Metric and coverage rules

Saved observations are not live counters. Sync merges current collector data with tracked collector history and the previous website snapshot. It preserves earlier valid values and observed countries, and retains the highest saved engagement observation per reel/metric. Explicit corrections or invalidations must not be restored from older snapshots. Downloads and reports are regenerated from retained observations.

Unknown counts remain unavailable; recorded zeroes remain zero. Instagram's abbreviated labels keep their source precision and approximation metadata. Grid engagement contributes to totals before individual reel-detail capture. Complete empty grids can establish zero totals; unfinished grids cannot establish a final reel count. Access restrictions and extraction failures remain review work; readable content alone does not prove that an absent metric is hidden.

Calendar dates retain their precision. Timeline estimates from relative labels use the observation timestamp; day/month labels use the observation year. Original labels stay in source records. The timeline counts each reel once, supports daily reels and monthly profile creation views, and computes daily reels per distinct posting profile. Hover/tap or arrow-key controls inspect chart points.

Country metrics use saved account countries and report the profile coverage for the selected value. Engagement averages include profiles with a saved metric value, including zeroes. Rankings show profile counts for engagement metrics. Summary values include full totals in tooltips; mobile summary cards can reveal their descriptions on tap.

The same overview grid includes **Hypothetical economic benchmarks**, recalculated from the prepared snapshot during every changed build. No current dataset totals are hardcoded. `npm run sync` followed by `npm run build` refreshes them with the other stats. Benchmark numbers use the same typography as the stored totals. Ranged metrics display one labelled **benchmark reference**, the geometric midpoint `sqrt(lower × upper)`, with both bounds and the full reference amount in the hover/focus/tap explanation. This is a display convention that balances proportional distance between rates, not a statistical expected value or a prediction inferred from profile data. Eligibility, audience geography and qualified views are unknown. Tap again, tap outside, or press Escape to dismiss. Rates live in `lib/economic-benchmarks.mjs`; source links, formulas and limitations remain in the collapsed **About these estimates** notes beneath the cards.

- Advertising-equivalent value: saved reel views / 1,000 × USD 2.10–4.29 CPM, treating organic views as equivalent paid impressions.
- Historical creator payout equivalent: each reel's saved views / 1,000 × USD 0.017–0.16 RPM, added per profile and globally without rounding intermediate amounts. Also shows the average per profile with saved views and the average of the ten highest profile totals (or all measured profiles if fewer than ten). Unknown views stay unavailable; recorded zero views count toward coverage and averages. These historical bonus examples do not establish eligibility, qualified views, bonus periods or caps; actual payouts may be zero.
- Meta advertising revenue scenario: saved views / 1,000 × the CPM range × 0.10, assuming one ad per ten organic views. The frequency is unverified, and attributable Meta revenue is unknown.
- Account resale benchmark: all tracked profiles × USD 298 median advertised Instagram account price. Asking prices are not transactions; unavailable accounts may have no resale value.
- Engagement acquisition cost equivalents: saved followers / 1,000 × EUR 4.30 and saved reel likes / 1,000 × EUR 1.30, displayed separately. Follower totals retain the existing saved peak rules. Historical artificial-engagement market costs do not imply that this dataset's engagement was purchased.

These benchmarks describe different economic concepts and must not be added together. USD and EUR are not converted. They describe stored observations, not revenue earned within the site's analysis period. Counts can be partial or approximate. The CPM range compares different historical samples rather than a single current market rate.

The country map has nine views, including total historical payout equivalent and payout equivalent per measured profile. Both display USD ranges; shading and ranking use range midpoints. Country averages divide by profiles with saved views, including recorded zeroes. Global totals retain profiles without a stated country, while country totals omit them. Countries identify accounts, not audience locations or monetization eligibility; the same hypothetical RPM range applies everywhere.

## Original profile photos

Profile photos must use original square image bytes, never screenshots of Instagram's circular UI. The collector downloads the loaded image URL and saves `collector/data/<username>/profile.jpg` with `profile-picture.json` provenance (source, dimensions and SHA-256). Website sync only copies a collector avatar when those bytes match the original-image provenance. Failed downloads preserve the existing image; there is no screenshot fallback. A circular avatar already baked into a legacy screenshot cannot be uncropped.

`npm run restore-profile-photos` repairs existing avatars from the most recent known square CDN-sized Git snapshot, then tries saved original URLs and previous-deployment originals for missing candidates. It updates the collector cache/provenance and website avatar together, preserves already-verified originals, and reports unresolved photos in ignored `.cache/avatar-restoration.json`. This maintenance command changes images; ordinary sync does not need to run it. Unavailable accounts with expired image URLs may have only a cropped screenshot left and remain explicitly unresolved.

## Manual cover publication

`data/database/manual-cover-groups.json` is the source of truth. Only completed entries in `groups` contribute reel-cover images to the website. Miscellaneous, unreviewed, active and draft covers stay exclusively in collector storage. Every collector original is retained.

`npm run sync` copies one original reference per completed collection to `snapshot/media/collection-<reference>.jpg`, writes the member-to-reference mappings in `media-aliases.json`, and writes `manual-cover-publication.json` and `cover-collections.json`. All member reels use the same reference wherever the site displays a cover. Singleton completed collections also publish one image. Separate collections retain separate references even if their bytes match. The website no longer downloads individual reel thumbnails or copies individual collector covers. Obsolete website covers, legacy cover analysis and legacy fingerprint metadata are removed after validating every reference source.

`npm run build` verifies the manual publication plan against the published manifest and refuses stale references or mappings. It copies only the allowed references into `dist/` and removes obsolete output. If completed groups or superalbum names, membership or assignments change, run sync before building; superalbum metrics include assigned drafts and the active album. Miscellaneous decisions do not publish images. `npm run publish-covers` can republish decisions without reprocessing profile records. The old `deduplicate-cover` command and automatic grouping implementation have been removed. Sorting suggestions in the localhost matching helper remain independent of website publication.


## Incremental updates

Local cache files live in ignored `.cache/`. Losing the cache causes a cold preparation/build, never loss of snapshot data. The first run after upgrading establishes the cache and can still take time. Source JSON is content checked; unchanged binary images reuse digests while size, modification time and change time match. Collector history and manually changed snapshot files invalidate the relevant profile. Completed manual collections supply reel-cover images; verified original collector avatars supply profile photos.

```sh
npm run sync
npm run build
npm run serve
# After reviewing the preview:
npm run deploy
```

`npm run publish-covers` republishes completed manual decisions without reprocessing profiles. `npm run sync -- --full` reprocesses all profiles; `--refresh-media` also requests remote image refreshes. `npm run build -- --full` renders every profile again. Shared overview/catalog pages are refreshed when build inputs change; profile pages are reused unless their data, image references, resolution, index position, template or displayed build date changes. Text-match comparison graphs retain unchanged pairs and compare added/edited texts; completed manual collections determine published reference images and their reel mappings.

## Deployment

The normal path builds once locally and publishes the same `dist/` that `npm run serve` displays. One-time setup, from `website/`:

```sh
npx vercel@69.5.1 login
npx vercel@69.5.1 link
```

Select the **existing dedgram project**, not a new project. Vercel may store the link in `website/.vercel/project.json` or the repository-root `.vercel/repo.json`; the deploy command accepts both and explicitly targets the resolved project and team. No credentials belong in Git.

```sh
npm run deploy:check        # Validate and package locally; no upload
npm run deploy             # Publish the existing build to production
npm run deploy:preview     # Upload a preview deployment instead
npm run deploy:dry-run     # Ask Vercel CLI to validate without uploading
```

Deployment verifies both current website inputs and every `dist/` file against the successful build manifest. It refuses stale or edited output instead of silently rebuilding something you have not previewed. It packages static files in `.vercel/output/` at the linked project root (the repository root for a repo link with directory `.`), launches the CLI from that same root, and uses Vercel Build Output API v3 with `vercel deploy --prebuilt --archive=tgz`, avoiding a second website build on Vercel. Archive mode avoids the upload request's 15,000-file limit. Use the dedicated preview/dry-run commands above: Windows PowerShell can consume flags forwarded through npm. The wrapper also honors npm dry-run configuration and prints the selected mode before doing any work. Dry runs validate locally but cannot confirm server-side upload acceptance. Uploading and activating the deployment still take time. Packaging copies changed files and removes obsolete files.

Both Vercel configurations skip Git builds by default. This takes effect when Vercel uses the committed configuration; it does not change the live project's dashboard settings immediately. To restore remote Git builds intentionally, set `DEDGRAM_GIT_BUILD=1` in Vercel. The ignore script then builds only when website inputs or the shared npm logging wrapper changed, using `VERCEL_GIT_PREVIOUS_SHA` when available; missing Git history conservatively permits a build. Remote fallback builds need the committed snapshot and prepared cover analysis, and may be cold because the normal persistent cache lives locally.

The website remains static: no runtime database, Instagram session or application server is required. A local build or commit alone does not publish anything.

## Local manual cover matcher

Run `npm run covers` from `website/` and open the printed localhost URL (normally port 3100). The left 30% holds the reference reel; the right side shows 100 original collector covers per page without scrolling. Click a candidate to assign its reel to the reference cover; click again to undo. Arrow keys move focus through the 10-column grid; Space toggles a cover. Shift+arrow or Shift+click selects a range. Ctrl+A (Cmd+A on macOS) selects the current page, and Ctrl+Shift+A clears only that page. Selections on other pages remain saved; text-input shortcuts keep their normal behavior. Page navigation and selections save immediately. Group titles reject duplicates after Unicode normalization, case folding and whitespace normalization. Similar titles show a warning but remain allowed; unnamed groups remain allowed. Group names autosave after typing pauses, and are also saved with the next selection or navigation action. Search completed groups by name or reel shortcode in the group picker. Marking a group done removes every member, including the reference, from subsequent candidates and leaves the reference empty for you to choose the next one. It keeps the current page and ranking context, preserves unselected covers in their existing slots, and fills only the newly assigned slots with remaining covers. Skip defers an untouched reference without marking it done; Random chooses another unfinished reference. Both preserve finished groups and refuse to discard a named or selected draft. Completed groups can be reopened to correct selections after finishing the current named group or selections.

Candidates default to Closest visual match. The helper reuses the old content-keyed cover fingerprints and caches missing fingerprints and file stamps in ignored website/.cache/cover-similarity.json. Changing references reranks cached fingerprints rather than decoding images again. Ranking compares sampled colours and aspect ratio; it is a suggestion order, never an automatic match, merge or selection. Same profile first and Catalog order remain available. Sorting is session-only and does not write manual-cover-groups.json. Reopened groups show only their existing members. Show all unfinished returns to the full gallery. Use as ref on a selected tile changes the representative without removing the old reference, group name or other members; all mappings update immediately.

Browse without reference clears the left panel and shows only unassigned covers, with normal pagination. Click any cover to make it the new reference; similarity and profile-based sorting then become available. An untouched reference returns to the catalogue. A named group or one with selected members is preserved as a draft, its members stay out of the unassigned catalogue, and the saved-group picker can resume it. Clearing the reference retains the page and existing similarity/profile/catalog ordering; the previous reference is only a ranking context, not an active assignment. An untouched cleared reference is appended to the catalogue rather than shifting all the existing pages. Reference-free mode, its page and this ordering context survive restarting the helper.

Reviewed - miscellaneous is separate from matching groups: select unrelated covers and use Mark as miscellaneous to review the reference plus the selections, keeping each reel mapped to its own original cover. Reviewed covers leave the unassigned queue and appear in the miscellaneous entry in the saved-group picker. Restore returns a cover to the queue; Use as ref removes it from miscellaneous and starts a matching group. Decisions save immediately and resume after restarting.

Use **Albums & superalbums** in the header to switch the same 30% left / 70% right workspace to album organization (no modal). The left pane holds assignment controls and saved superalbums; the right pane lets you browse named album cards (the existing matching groups), search album names, and select a superalbum in the left sidebar to see its albums in the visual grid on the right, and filter by completion status. The sidebar shows cover previews and album counts, with a separate superalbum name search. Open an album card to review its reels. Search for a name such as `ronaldo`, click **Select all matching**, choose a destination in the left pane and click **Move selected**. Click album covers or their checkboxes to toggle selection. Shift+click and Shift+arrow select ranges; arrows move focus, Space toggles selection, Ctrl+A selects all matching albums and Ctrl+Shift+A clears them. Text inputs retain their normal shortcuts. To create a parent and assign the selection together, enter a name and click **Create & add selected**. Choose **Without a superalbum** as the destination to remove assignments. Selection is limited to the current search and filters; changing them drops hidden selections. Bulk changes save together in one revision. To rename or remove a superalbum, select it in the left sidebar first. Removing a superalbum preserves its albums and their reels.

This adds one level: **superalbum → album → reels**. The hierarchy saves immediately in `data/database/manual-cover-groups.json`: `superalbums` contains `{ id, name }` records, and each assigned group has a `superalbum_id`. Albums receive stable `id` values so changing a reference cover or reopening a group preserves its parent. Completed albums, drafts and the active album all support assignments. Existing files load without a migration command; the new fields are written on the next saved change. Sync publishes the hierarchy for the overview's superalbum metrics table.

The resumable session and explicit reel-to-cover mappings live in `data/database/manual-cover-groups.json`. Each mapping includes the reel URL, representative reel URL and local cover path. One catalog entry is shown per distinct reel shortcode; repeated captures of the same reel across collector folders do not create extra entries. Website sync publishes completed collection references and superalbum membership; build validates and consumes that publication. Original image files are preserved. The helper binds to the loopback interface and is not part of the deployed website.

## Logs

Npm scripts write ignored transcripts and run summaries under `.logs/website/` at the repository root, with periodic heartbeats for long commands. Run status and output help diagnose failures; the saved snapshot remains the source for public metrics. Keep credentials, browser profiles, temporary screenshots, and local logs out of commits.
