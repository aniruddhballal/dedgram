# Android app version history

## 3.2.3 - Accept usernames starting with underscores

The Android collector accepts Instagram usernames that start with underscores when adding or importing profiles.

## 3.2.2 - Continue through sensitive share confirmation

Reel link capture recognizes Instagram's sensitive-content sharing confirmation and activates **Share Anyway** before looking for the normal **Copy link** action.


The Android app uses semantic versioning. The canonical current version is stored in the repository-root `VERSION` file; Gradle reads that file for both `versionName` and the monotonically increasing `versionCode`.

## 3.2.1 - Continue past sensitive reel warnings

Profile analysis recognizes Instagram's **See reel** action in either warning layout. It resumes normal capture once the reel loads and stops with a clear message if the warning persists.

Android unit tests, lint, and optimized preview assembly passed. The signed APK upgraded the connected phone from 3.2.0 in place, and the shared workspace checksum matched before and after installation.

## 3.2.0 - One profile analysis action

The Android catalog has one **Run analysis** action for selected profiles. It captures missing profile details, scrolls through the profile's Reels tab, reuses verified complete captures, and retries incomplete reels. The catalog supports username and URL search, date-added order in either direction, and an incomplete-only view. Partial analysis stays runnable even when the reel count is already verified.

Validation passed for 207 Android unit tests, lint, and optimized preview assembly. The preview APK upgraded the connected phone from 3.1.18 to 3.2.0 in place. The shared workspace checksum matched before installation and after launch.

## 3.1.18 - Instant workspace resume

Dedgram now restores a validated app-private workspace snapshot before touching the Documents provider. The full no-action loading state remains in place until profiles, reels, and queue data are ready, while subsequent launches avoid reopening hundreds of individual JSON documents. The snapshot is refreshed whenever Dedgram writes workspace data and is rejected when the connected workspace file layout changes.

## 3.1.17 - Fast workspace startup

Startup keeps the blocking no-action loading state until the complete workspace is ready, while avoiding duplicate reads of the per-profile and per-reel Documents/dedgram records. Profile and reel data are loaded through one cached document pass, and repeated workspace checks reuse the in-process cache instead of rescanning the folder. This keeps reopening the app responsive without exposing profile actions before its data is ready.

Validation: debug unit tests and optimized preview assembly pass; the preview APK is version 3.1.17.

## 3.1.16 - Stop immediately on Instagram action rate limits

Instagram post-copy warning messages, including "This action could not/couldn't be completed" and "Try again later," are classified as rate limits. URL capture checks for that warning while waiting for the clipboard and stops the entire analysis before returning, retrying or advancing.

Validation: all 205 debug unit tests pass.

## 3.1.15 - Safely activate non-clickable Copy-link labels

When Instagram exposes Copy link as a non-clickable semantic label, URL capture may activate only its nearest tightly bounded clickable tile inside `direct_external_reshare_row`. The whole row, reel viewer, mixed-action containers and unrelated ancestors are rejected, preventing Camera, Audio or Create actions while retaining URL extraction.

Validation: all 202 debug unit tests pass, including exact-control, safe-tile and viewer-ancestor rejection cases.

## 3.1.14 - Remove unsafe Copy-link container fallback

Reel URL capture now activates only Instagram's exact semantic Copy link button or label. It no longer clicks a broader parent container, which could route to Camera, Audio or another Instagram action on changed layouts. If the exact control is unavailable, the capture fails safely and preserves the partial checkpoint.

Validation: Copy-link regression tests and the full debug unit-test suite pass; optimized preview installation is verified in place with the persistent signing key.

## 3.1.13 - Attribute complete-analysis reels to the selected profile

Complete account analysis now treats the profile that started the run as the authoritative reel owner. Instagram can expose another username or multiple users around a reel; those labels no longer stop analysis, invalidate Copy-link return verification, or assign the saved reel to the wrong account. Manual queued-reel capture keeps its existing account verification.

Validation: all debug unit tests pass, including the mixed-author complete-analysis regression.

## 3.1.12 - Smoother catalog return and profile search

Returning to dedgram keeps the existing workspace visible instead of showing the full loading screen again. Profile search updates are debounced while typing, and the profile pagination control is separated into a padded footer with a visible progress count.

Validation: debug unit tests pass and optimized preview assembly passes. The APK was installed on the connected phone after a full uninstall because the original signing keystore was unavailable; the external profile/reel store was backed up and verified unchanged at 247 profile files and 247 reel files.

## 3.1.11 - Verify reel position across Copy link and stop on phone rate limits

Fixed post-copy identity comparison rejecting a stable reel when live engagement counters changed. Unchanged account, caption and collection position now confirm return when position metadata exists; absent position metadata retains strict signature verification. Loading/unavailable return states get bounded settling retries. Paging tolerates a changed loaded collection size at the same verified position without treating a partial inventory as a complete scan.

Added access-gate checks during Share, caption, metrics and pre-scroll processing. Rate-limit reasons survive navigation failure reporting so the direct-account batch stops its session instead of continuing to another profile. Warning dialogs are not dismissed by these steps. Existing Copy link tile restrictions and camera/audio navigation protections remain unchanged.

Validation: 202 unit tests pass, including new-top/saved-block/partial/new-end coverage, fresh-account capture, changed counter and position checks, growing collection metadata, and rate-limit termination. Optimized assembly passes. No phone interaction or installation was performed; the exact stop reason of the latest reported live run remains unverified without its saved checkpoint.

## 3.1.7 - Find offscreen Copy link in the Instagram Share sheet

Reel URL capture now searches the Share sheet's horizontal action row in both directions for the labeled Copy link control. The action order is not assumed. The URL still requires a fresh clipboard observation and matching reel before and after copying. Version code is 30107.

Unit tests and optimized preview build pass. `app/dedgram.apk` is the 3.1.7 preview APK (SHA-256 `c2c5e9b716f8216061989c927759928da7dc55380391d02050fb530c65a604f8`). Its signing certificate differs from the installed 3.1.6 app, so it cannot upgrade that installation in place. The original signing keystore is required for a data-preserving phone upgrade.

## 3.1.6 - Resume saved reel blocks with entry and exit checks

After matching one saved complete reel URL, account analysis skips the remaining consecutive complete captures in saved order without copying intermediate URLs. It verifies the block’s exit URL before accepting skipped coverage, then collects new or incomplete reels normally. A mismatched, unreadable or missing exit saves a visible Resume verification failed issue and advances the batch to its next account. Checkpoints distinguish individually verified URLs from positions inferred between matching endpoints. Canceling mid-skip does not confirm the skipped middle. Version code is 30106.

Validation: 189 unit tests pass, including the new-top-reel plus ten-saved-reels example, a 100-reel saved block with only two boundary URL checks, wrong/unreadable exits, cancellation before exit, incomplete records, checkpoint failures and continuation to the next batch account. Optimized preview build and lint pass (zero errors, 38 warnings). `app/dedgram.apk` reports 3.1.6 / 30106 and verifies with the same signing key as 3.1.5. APK SHA-256: `daf210cab892106bafc88db2b6b350bf6c2d01e0b04357e13b6be7517bb03670`.

## 3.1.5 - Reuse saved captures when resuming account analysis

Account analysis reuses a successful saved profile after verifying the account header and checks saved reel captures by account and verified canonical URL. Matching complete captures skip caption/date/metrics work and capture rewrites; new or incomplete records receive a full capture. Resume loads the account’s saved captures once and preserves their original observation times. Progress and checkpoints distinguish saved, reused, fresh captures and current verified coverage. Reordered or newly pinned reels are checked individually; no position-based blind skipping is used, and old checkpoint counts cannot establish a current total. Version code is 30105.

Validation: 174 unit tests pass, including 100 saved / 120 current reels, reordered or newly pinned reels, interrupted resumes, incomplete captures, unchanged original observations and unverified totals. Optimized preview build and lint pass (zero errors, 38 warnings). `app/dedgram.apk` reports 3.1.5 / 30105 and verifies with the same signing key as 3.1.4. APK SHA-256: `7e6183edf463f402704d7ed209deb21eae0a48f4f65e35aa5c8778d532e45096`.

## 3.1.4 - Start all capture actions inside dedgram

Removes Quick Ball, its floating action menu, position handling, saved-profile highlighting and haptic feedback. Profile details and account analysis start from the workspace Run menu. Each expanded profile now offers Add reels to paste validated reel URLs into its queue, then Run reel URLs starts collection. Automatic runs retain progress and Stop controls. Updated app guidance and accessibility description; removed the unused vibration permission. Version code is 30104.

Validation: 157 unit tests pass, including app action availability, pasted URL validation and confirmation that Instagram creates no floating action UI. Development build and lint pass.

## 3.1.3 - Blocking loading feedback

Workspace loading, folder connection, imports, profile saves/renames/archive changes, saved reels, queue updates/retries and batch preparation now use an opaque full-screen loading surface with a prominent spinner, an action label and explicit instructions to wait without tapping or performing other actions. Storage work runs off the UI thread; the modal blocks interaction and Back until work and subsequent refreshes finish, and releases on failure. Version code is 30103. The optimized preview APK is saved at `app/dedgram.apk`. Validation: 157 unit tests pass; preview build and lint pass (zero errors, 38 warnings). APK metadata confirms 3.1.3 / 30103 and its signature verifies. This machine generated a new debug signing key, so this APK cannot update an installation signed with the earlier key. APK SHA-256: `b4277073f22334395db4205217eb2acd91a435bcfb5c23da388fd5795ab2e8f7`.

## 3.1.2 - Typed storage folders and responsive startup

Separates per-account profile details and reel data into `profiles/` and `reels/`, with a migration marker under `system/`. Existing combined records are split and verified before their root copies are removed. Older backup and migration copies can be cleared after verification; ongoing saves do not create backup JSON files. The home screen reads saved data off the UI thread, shows profiles before reel totals finish loading, and renders large profile lists in groups.

## 3.1.1 - Skip completed and excluded profiles in batches

Profile details, reel counts, account analysis, and queued reel captures skip completed and excluded profiles while keeping their records visible.

## 3.1.0 - Profile-centered pipeline (in development)

Reworks the app around one searchable profile workspace and independently durable profile documents. Profile details can lead directly to account reel analysis; reel counts and imported reel URLs are optional. Selected URL failures can be retried while preserving earlier captures. The interface uses a dark neutral palette and pinned Lucide outline icons. The profile and reel accessibility extractors, temporary capture session limits, and payment-app safeguards remain in place. This version is still under device validation; the checked-in optimized APK is not yet the 3.1.0 release.

## 2.7.0 - One curved Quick Ball handle for all capture actions

Replaced the three independent floating controls with one slim, curved edge handle. The crescent's hollow side faces its docked edge. Tap it to reveal a mirrored fan of Profile, Reel and Analyze actions, using new native outline icons and readable label backings. Outside taps and Close dismiss the menu without activating Instagram beneath it. A selection removes the menu before invoking its existing capture flow. Dragging docks to the nearest edge and persists edge/relative height; a narrowly scoped gesture exclusion prevents Android Back from intercepting a handle drag. Saved-profile highlighting, temporary-session restrictions, profile-avatar overlay hiding, queue and complete-analysis progress/Stop controls are preserved. Busy actions are disabled and pending selections are canceled on teardown. No general overlay permission or scraping/data-schema change is introduced. Version code is 20700; optimized preview assembly refreshes `app/dedgram.apk`.

Validation: 137 unit tests pass, including outside dismissal, collapse-before-dispatch for all three actions, canceling pending work on teardown, busy/avatar hiding and dock-position persistence. Preview/release builds and preview lint pass. Connected-phone research is recorded in [Quick Ball verification](research/quick-ball-2026-11-16.md).

On the connected phone, both docking directions and all three menu actions were verified. Analyze completed missp.riyax1's profile and all seven reels with clean canonical URLs, zero reel field errors and confirmed total seven. Preview lint reports zero errors / 28 warnings. Repository/preview APK SHA-256: `EC0491019E69B5F1920293557D6CD3352530C67AF4003DC5F4FBE07422143D56`.

## 2.6.1 - Keep About inspection inside the account page

Fixed Complete analysis selecting Instagram's outer navigation pager as an About-page scroll target. Short About pages now finish without scrolling unrelated containers, and invisible screens cannot supply selectors or receive capture actions. Increased the focused copied-link read window to six seconds for slow Android/Instagram animations, preserving clipboard freshness checks. Paging accepts live metric changes only when owner, caption, collection position and count still match; identical captions require changed collection-position evidence. Version code is 20601; optimized preview assembly refreshes `app/dedgram.apk`.

Validation: all 132 unit tests pass, including the connected-phone short-page fixture, refusal to scroll its navigation pager, and hidden-profile isolation. Preview/release builds pass; preview lint has zero errors and 29 warnings. See [About navigation investigation](research/about-navigation-fix-2026-11-16.md) for the reproduced failure and phone validation.

On the connected phone, one analysis tap completed missp.riyax1's profile and all seven reels, with seven confirmed in both total fields, all positions 0 through 6 covered, canonical URLs and zero reel field errors. Repository/preview APK SHA-256: `C8A6DCE3A8FA439D06E352DF461AE405C419770395DFA5D66D12AC9B1F0B1BFE`.

## 2.6.0 - Complete account analysis from one floating control

Added a draggable purple checklist/play control that composes profile capture, profile Reels-tab navigation and sequential full reel captures. Its live progress panel shows saved counts and provides Stop. Saves durable per-profile checkpoints and unique canonical shortcodes, distinguishes partial saved counts from a verified total, detects terminal collection positions, and does not mark stalled or interrupted scans complete. Confirmed totals and analysis results appear in both compact and expanded profile entries. Restored known reel panels from an interrupted run are dismissed only after verifying account and collection context. Existing temporary-session limits and mutually exclusive capture workflows are preserved. Version code is 20600; optimized preview assembly refreshes `app/dedgram.apk`.

Validation: all 127 tests pass; debug, preview and release builds pass; preview lint has zero errors. The connected phone completed reposted's profile and all 11 reels from one tap, saved both confirmed total fields as 11 with zero reel field errors, and displayed that total in the catalog. A separate Stop test retained two saved reels and a partial count of two without a total; a regression covers stopping during reel 8 with exactly seven saved. Repository/preview APK SHA-256 matches `CDFC7AB29C0AC6D37988EE0F1B522F48A695DCE5E2A4DB97F0A2DA5A4649F5CF`. See [Complete analysis research](research/complete-analysis-2026-11-15.md) for terminal-position evidence and safeguards.

## 2.5.4 - Automatic canonical URLs for individual reel captures

The reel icon now opens Share → Copy link automatically, reads a fresh copied URL through a brief focused accessibility overlay, strips tracking parameters/fragments, and verifies return to the original reel before continuing caption/date/metrics capture. Saves canonical URL, shortcode, URL verification evidence and explicit URL errors. Expanded reel entries expose the link and an Open reel action. Stale clipboard data, unknown destinations, missing controls and changed reel identity cannot silently supply a link. Existing queue URL capture is preserved. Version code is 20504; optimized preview assembly refreshes `app/dedgram.apk`.

Explicitly sponsored ads are skipped for ordinary icon capture; their alternate caption and metrics layouts are outside the requested feature.

Validation: all 108 tests pass; debug, preview and release builds pass; preview lint reports zero errors. On the connected phone, two normal reposted reels gained clean matching URLs and completed their existing detail capture. Reopening the links, including the new Open reel action, returned to the matching content. Installed package metadata confirms 2.5.4 / 20504. Repository/preview APK SHA-256 matches `5CA0CA46960C4B92244BA9180A385872064505D72C1F6E4BE0BCB466B2C6FF91`. See [reel URL capture research](research/reel-url-capture-2026-11-15.md) for evidence and limits.

## 2.5.3 - Independent collapsible catalog entries

Moved the info icon directly beside BOT SCRAPER. Each profile and reel now starts as a compact, single-line bar with an expand/collapse indicator. Tapping it shows the existing complete details, independently of other entries; choices persist across search, tab changes and reopening the app. Stable profile/reel identities keep each choice separate, failed captures retain a visible warning indicator, and details are created only when first expanded. Version code is 20503; optimized preview assembly refreshes `app/dedgram.apk`.

The info glyph is proportional to the subtitle and constrained to the text row's original height. A larger delegated touch area keeps it easy to tap without pushing the version or counts down. A layout regression checks that hiding the icon does not change header height or the right-hand block's position.

Validation: all 98 unit tests pass; debug, preview and release assembly pass; preview lint has zero errors. Connected-phone checks confirmed independent profile/reel expansion, full detail rendering, remembered choices across tab changes and app upgrade, compact header alignment, and opening info by tapping outside the small visible glyph within its larger touch area. The installed package is 2.5.3 / 20503. Repository and generated preview APK SHA-256 matches `4549A40E99B5F45BB6D0D2AAB48AFB1E7370E90DFD7DA013C6019CA89872083A`. Capture remained off during catalog testing.

## 2.5.2 - Balanced header and compact capture controls

Changed the header subtitle to BOT SCRAPER and added combined saved profile/reel totals beneath the version. Moved all collection instructions, storage notes and privacy guidance into a single scrollable information dialog behind the header's info icon. Both catalogs now lead with actions and saved data. Replaced the settings/stop button pair and textual access status with one right-aligned Capture session switch. Enabling opens Android settings with a fresh start request; disabling preserves the existing stop/disable behavior and settings fallback. Programmatic switch refreshes follow Android's actual state without launching settings or arming a new session. Version code is 20502; optimized preview assembly refreshes `app/dedgram.apk`.

Validation: all 93 unit tests pass, including guidance visibility, combined totals independent of search, settings launch without premature ON state, and disable fallback without arming another session. Debug, preview and release assembly pass; preview lint reports zero errors. Connected-phone checks confirmed both catalogs show 3 profiles / 27 reels, one info tap reveals guidance, switching on opens accessibility settings, and switching off disables an active service. Access was off at the end. The installed package is 2.5.2 / 20502; repository and generated preview APK SHA-256 matches `D0F14CE641DC5FC99CF0F14AC7B7D5935C0AFB4E42418EB3248878B09D10F3CE`.

## 2.5.1 - Show captured profile details in the catalog

Profile entries now show the captured avatar, counts, display name, bio, category, country, join date, former username count and observation timestamps. Each field distinguishes saved values, verified not-shown states and extraction failures with the actual reason. Rounded counts retain their displayed precision; zero stays a real value. Saved header text expands inline, and failed refreshes can reveal the previous successful capture separately. Username-only records remain supported. The optimized preview build refreshes `app/dedgram.apk`; version code is 20501.

Validation: all 89 unit tests pass, including four profile presentation regressions for failures, absence, rounded/zero counts, expandable sources/history, legacy timestamps and invalid images. Debug, preview and release builds pass; preview lint has zero errors. Connected-phone inspection confirmed the saved avatar, Unicode bio, account fields, unavailable states and header expansion. The installed package is 2.5.1 / 20501, and repository/preview APK SHA-256 matches `4E7BDE6E70A8367F44ECCE82B8A17E4E51D1A4306B1FBA3F9D164A0919015998`.

## 2.5.0 - Profile details and verified field availability

The alien profile control now captures header counts, expanded bio, display name, category, avatar PNG, country, join date and former username count. It opens About this account semantically and returns to the original profile. Exact post counts are distinguished from rounded displays. Each field records captured values, evidence-backed not-shown states, or extraction failures; genuine absence permits a successful save, while extraction/navigation failures persist diagnostics and show a red status banner and catalog warning. Repeated captures update the existing username record while preserving first-seen time and the prior successful observation on failed refreshes.

Enabled nonimportant Instagram layout nodes needed to verify optional sections, plus screenshot capability for the avatar crop only. Capture remains temporary and Instagram-scoped; no reel inventory scan is added. Profile documents gain exact-folder access, last-good backup and readback verification. Existing records remain readable. Version code is 20500; the optimized preview build refreshes `app/dedgram.apk` for an in-place device upgrade. See the profile capture investigation for tests and limitations.

## 1.0.0 — Initial AInsta release

Commits from the buildable Android shell through the first packaged AInsta release established the app, profile storage, strict username extraction, the accessibility capture service, and the catalog screen.

Key range: `203442f` through `4277b7e`.

## 1.1.0 — Capture foundation hardening

Added broader device compatibility, profile edge-case handling, a draggable capture bubble, and Instagram-only visibility.

Key commits: `548557b`, `51d6d5c`, `f798860`, `5858f84`.

## 1.2.0 — AInsta capture identity and feedback

Added the pixel-alien identity, success/failure feedback, and stronger profile identity extraction.

Key commits: `d8abc91`, `358feac`, `0689b98`, `0961da5`, `e588abb`, `fe99c78`.

## 1.3.0 — Profile catalog refinements

Added profile search, keyboard-safe layout behavior, external catalog synchronization, stricter UI-label filtering, improved inset handling, and saved-profile highlighting.

Key range: `54dced9` through `8f94519`.

## 2.0.0 — dedgram rebrand

Renamed the application and package branding from AInsta to dedgram and introduced the dedgram visual identity.

Key commits: `ba2833a`, `a256880`, `d71c617`, `9fd197b`.

## 2.1.0 — Reel collection mode

Added the separate reel collection workflow, reel accessibility extraction, Likes and plays handling, UTF-8 caption capture, field-level errors, reel storage, and the dedgram reel control.

Key commit: `9f0118e`.

## 2.2.0 — Historical AInsta profile control restored

Restored the historical AInsta pixel-alien profile control and applied the current rounded-square presentation.

Key commit: `c911084`.

## 2.2.1 - Optimized installable build

Enabled R8 code shrinking and resource shrinking for optimized release/preview builds, added a debug-signed non-debuggable preview variant for device testing, and synchronized the repository APK from that optimized preview build.

## 2.2.2 - Bound accessibility sessions after Google Pay compatibility report

Recorded the [payment-blocking issue and original screenshot](issues/2026-10-31-google-pay-payments-blocked/README.md), with a [commit-level investigation](issues/2026-10-31-google-pay-payments-blocked/INVESTIGATION.md). Removed coordinate gesture capability, global Back actions, general overlay permission, and background interactive-window searches. Restored Instagram-only event filtering and added active-window checks, cancellation of pending work, and complete accessibility disablement when leaving Instagram, locking the phone, stopping capture, or reaching the session limit. Added an in-app stop control, single-use start requests to reject automatic service restarts, and payment compatibility guidance. Captions must be expanded before capture; unavailable semantic controls produce field errors. Google Pay recovery remains unverified on the affected phone.

## 2.3.0 - One-tap reel caption and publication evidence capture

The reel control now expands the current reel caption, reads the caption and publication footer, closes that verified sheet, opens Likes and plays (including the Reactions and plays variant), and restores the reel view. Publication labels are saved verbatim with UTC observation time, epoch milliseconds, device timezone and locale; relative ages are not converted into fabricated exact publication dates. Full calendar labels retain displayed years.

Fixed short-caption selection, accessibility author prefixes and non-breaking spaces in usernames, off-screen background nodes incorrectly marked visible, counts leaking into another metric, and hidden-likes panels containing a single plays count. Explicit owner-only likes and empty comments have separate handling; unreadable counts remain errors.

Instagram-scoped semantic dismiss controls remain preferred for metrics panels. Caption sheets on the tested phone expose no working dismiss action, so this version adds one guarded Back action only after matching the live Instagram sheet's caption and date to the captured record. Instagram-only capture sessions, foreground checks, expiration, lock handling and cancellation remain enforced; no coordinate gesture capability or background-window search is added.

Built and installed as an optimized, debug-signed preview through `:app:assemblePreview`, which synchronizes `app/dedgram.apk`. See the research notes for device-test evidence and remaining limitations. No payment-app recovery claim is made.

## 2.4.0 - Persistent pending-reel queue

Added the pending/total count and Start/resume CTA in Reel Collection, with one-time scoped Documents/dedgram folder selection. The app processes null-status URLs sequentially, captures through the existing reel pipeline, writes canonical reels.json and checkpoints collected/partial/failed/deleted/review/rate-limit outcomes back into pending_reels.json. Added a live progress/Stop overlay, resume without repeating completed entries, source URL/shortcode association, canonical document verification and preservation of earlier valid observations.

Visible rate-limit/access gates and load failures stop without retries. A bounded queue-only unknown-window navigation grace keeps normal Instagram deep-link transitions from ending the session; other app foregrounds, lock handling, explicit Stop and the existing 30-minute session deadline remain unchanged. This does not implement the previously cancelled one-hour session proposal.

The optimized preview APK is generated by the existing assemblePreview task, synchronized to app/dedgram.apk and installed by an in-place upgrade. Unit and connected-device evidence is recorded in the queue investigation notes.

## 2.4.1 - Continue dismissible sensitive-content warnings

The queue can semantically click the exact See reel control on a verified Sensitive content interstitial once, then verify the loaded reel before capturing. Persistent warnings and age/login gates remain review states; visible throttling takes priority over any warning. Added regression tests for successful confirmation, persistent warnings, unrelated/hidden controls and rate-limit priority. Documented that standard UI automation dumps suppress the app's accessibility service and must not be used during live capture monitoring.

## 2.4.2 - Distinguish verified unexposed counts from capture failures

Added per-metric availability evidence for comments/reposts/shares/saves when two intact action-strip observations show no count and the caption/date/likes/plays pipeline succeeds. Such null metrics are resolved and do not force partial status; unreadable nodes, placeholders, missing controls, failed panels and navigation errors remain blockers. The reel list labels verified absence Not exposed. Retained older numbers and additional record metadata survive rewrites. Existing partial records require new evidence before promotion.

## 2.7.1 - Continue past individual queue failures and refine capture overlays

Queue load/identity timeouts and identity changes are checkpointed as failed, with diagnostic context, and the next pending URL is attempted without retrying the failed URL. Unresolved reel-specific content warnings are review entries rather than batch blockers. Rate limits, login/security checkpoints, failed saves, Stop and session boundaries remain hard stops. Capture callbacks are cancelled before advancing so stale work cannot leak into another reel.

Replaced the purple queue and account-analysis panels with a compact charcoal surface, visible progress and an explicit Stop control. Refined the dockable Quick Ball handle, neutral pill actions, outline icons, spacing and opening animation. The optimized preview build remains synchronized to app/dedgram.apk and uses an in-place install.
## 3.0.0 - Selected profile pipeline and shared reel queue

Added bulk catalog entry, search selection, sort by confirmed reel count, reversible archival and selected profile-only batches. Profile captures use the existing verified extractor and save after each account. A separate grid scan counts reels without opening them; it stores a total only when Instagram exposes its item count and the grid end is observed. Ambiguous counts remain unresolved.

Selected reel-detail batches use the existing per-reel queue and run profiles in ascending confirmed-count order. Queue outcomes remain durable after every reel. A laptop export can be imported into Documents/dedgram/pending_reels.json, merging by shortcode without resetting phone results. The shared folder now initializes an empty queue if needed.

The existing 30-minute, Instagram-only accessibility session, explicit Stop, and rate-limit hard stop remain in force. The preview APK is minified and resource-shrunk with the same in-place upgrade signing key.

The catalog screen filters profiles by next collection stage and failure/review state, displays counts for each filter, and can order results by confirmed reel count or username. Select results selects exactly the visible filtered profiles. Laptop catalog exports include the collector's saved workflow evidence so phone filters can reflect previously completed work.

