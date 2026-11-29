# Phone collection pipeline

## Work is selected by evidence, not a single level number

Every profile can have independent profile-header evidence, a reel-count observation,
an imported URL inventory, and reel-detail outcomes. Count and URL import are optional.
After profile capture, a selected batch may traverse and capture reels directly from
Instagram. A URL-backed detail batch is another route when laptop URLs exist. When
verified reel counts exist, batch ordering uses ascending counts; profiles without a
count remain eligible and run afterward in stable catalog order. An unknown count
never blocks detail collection or gets treated as zero.

Filters describe actionable work: profile details missing/failed, count missing/failed,
reel details pending/failed/review, excluded, and complete for the evidence currently
known. A failed or unavailable item is saved and does not erase earlier observations.
Rate limiting stops the active run without retrying.

## Durable files

The chosen `Documents/dedgram` folder is the durable source of truth and survives an
app uninstall. Each `profile-<username>.json` contains that profile's header capture,
count observation, discovered reel URLs, reel captures, statuses, and checkpoints.
The directory listing is the catalog index, so it cannot disagree with a separate
index file. No single shared reel or queue file is rewritten for every reel. Each
successful profile/reel save changes only that profile's document. Before replacing
it, the app saves a sibling `.bak` copy and verifies both that backup and the new
document. A malformed current document can be recovered from its backup.

The app reads the old `profiles.json`, `reels.json`, and `pending_reels.json` as
one-time migration inputs when present. Migration leaves all three originals in place
and marks completion only after the new documents are verified. Imports merge by normalized username and reel
shortcode, preserve first-seen time and valid older fields, and never reset a captured
reel to pending. An export is simply a copy of the folder; the laptop importer reads
this schema and archives the source before changing collector data.

## App flow

One workspace presents: import/add profiles; filter/select profiles; run profile
details, optional reel counts, direct account reel traversal, or imported-URL detail
capture; inspect results and retry/skip decisions. Saved reel records are reached from
their profile. Import accepts both catalog and URL inventory formats through one
entry point and reports what was added, merged, or rejected. The profile and reel
extractors are unchanged; only their orchestration and storage adapters change.
