# dedgram Android

dedgram is a native Android companion for collecting Instagram profile details and reel metrics. Collection actions start inside dedgram and read the active Instagram accessibility tree during a temporary capture session. Automatic runs show progress and Stop controls over Instagram.

## Current workflow

The app has one profile-centered workspace. Connect the exact `Documents/dedgram` folder, import a profile catalog or discovered reel URLs, or add profiles in the app. Filter profiles by collection state or issue, select the matching results, and run profile details, an optional reel-count scan, direct account reel analysis, or an imported-URL reel queue. The direct account scan can follow profile capture without a reel count or imported URLs; known counts only determine batch order. A failed or partial URL result can be selected for retry without deleting its previous capture. An Instagram rate limit ends the active batch without retry.

Each account has a profile-details JSON under `Documents/dedgram/profiles/` and a reel-data JSON under `Documents/dedgram/reels/`. The app verifies writes and does not retain older copies. See [pipeline storage design](PIPELINE_STORAGE_DESIGN.md). The sections below document earlier 3.0.0 and 2.x behavior where they mention separate tabs or shared files.

## 3.1.11 capture and rate-limit corrections

Copy-link return verification uses unchanged owner, caption and accessibility collection position when position evidence is available, allowing live like/comment counters and the loaded collection size to change. Missing position evidence keeps the strict signature check; a different owner, caption or position still rejects the copied URL. A transient unavailable/loading viewer gets bounded settling retries before failure.

Caption, metrics, Share/Copy link and pre-scroll steps now inspect visible access gates. A rate-limit warning preserves progress and its `rate_limited` reason, stops the selected-account batch and ends the capture session without dismissing the warning or automatically retrying another account. This handles Instagram's restriction; it does not remove the restriction or establish a cooldown duration.

Regression coverage includes fresh profiles, new reels around saved complete blocks, partial captures splitting reusable blocks, position changes, counter changes, growing loaded inventories and rate-limit batch termination. All 202 unit tests and an optimized build pass. The changes have not been verified in a new live phone run; the connected phone was left untouched during this work.

## Current release: 3.1.12

The profile workspace defaults to unfinished work. Profiles explicitly reported unavailable by Instagram are excluded from subsequent collection while earlier data remains saved. Filters can expose excluded and completed accounts when needed.

Share → Copy link searches the horizontal external-action row in both directions. If the labeled icon cannot receive an accessibility click, the app may activate a visible clickable container inside that row only when it contains Copy link and no other labeled action. It does not climb arbitrary ancestors in the reel viewer; the safeguards against opening Create a reel or the audio page remain in place. A fresh clipboard observation and matching reel before/after copying are still required. Failed URL verification retains its specific error in the analysis checkpoint. Batch-end feedback reports complete, failed and excluded counts and the last account failure.

Version 3.1.10's optimized preview APK passed all 194 unit tests and was installed on the connected phone. Reconnecting the existing workspace restored 244 profiles and 624 capture records: 614 URL-linked captures plus 10 unlinked attempts. This verifies build and restoration; a new live account run is still needed to confirm Copy link behavior end to end on the installed version.

## Resume interrupted account analysis

Select an unfinished account and choose **Run → Analyze selected accounts** again. A successful saved profile is reused after checking the visible account header. New reels at the top are captured normally. When a copied URL matches a successful saved capture, the app finds the remaining consecutive complete captures in saved order, including that entry reel. It scrolls through the block without copying intermediate URLs, then copies the exit reel’s URL and compares it with the expected saved exit. After a match it resumes full capture at the next unsaved or incomplete reel.

For example: one new reel followed by ten saved reels means URL copies at reels 1, 2 and 11, then normal collection from reel 12. A saved block of 100 reels needs only its entry and exit URL checks. Incomplete or missing saved captures break the block and require full capture. Saved order uses the previous checkpoint’s ordered shortcodes, then remaining records in capture-time order for older/partial checkpoints.

An exit mismatch, unreadable exit or missing exit stops that account and records **Resume verification failed**, including expected/observed URLs where available. The batch continues to the next account. Saved reel payloads and their original observation times are preserved. Rate-limit and session safeguards still stop the overall run when required.

Intermediate coverage is accepted only after the exit matches. Stopping midway does not confirm those skipped positions. Checkpoints retain separate `url_verified_positions`, `boundary_skipped_positions`, `resume_blocks` and `resume_error` fields; `pending_resume` describes an unfinished skip. Matching endpoints assumes the saved order between them; intermediate URLs are intentionally not individually verified. A confirmed total still requires covered positions and stable terminal collection evidence. **Run profile details** remains available for fresh profile observations.

## Current features

- The header identifies dedgram as **BOT SCRAPER** and shows total saved profiles and reels beneath the version number, independently of the selected catalog or search filter.
- The **ⓘ** icon sits beside **BOT SCRAPER**. Profiles and reels start as compact, single-line bars; tap any bar to reveal or hide its complete details independently. Expansion choices persist across searches, tab changes and app restarts. Failed captures retain an exclamation indicator while collapsed. Detail views and avatar decoding are deferred until expansion.
- The info glyph is sized to the subtitle, with an expanded touch area that does not increase the header height or move the version/count block.
- The main screen contains a right-aligned **Capture session** switch, catalog tabs, collection actions and saved results. Tap the header's **ⓘ** icon once for all setup, collection, queue, availability, storage and privacy information.
- Turning the session switch on opens Android Accessibility settings for a fresh start request. Its checked state follows actual accessibility enablement. Turning it off stops capture and disables access; if the service cannot be reached, Android settings opens for manual disablement.

- Capture is a temporary session: start it from dedgram, enable access within two minutes, then open Instagram within 60 seconds of enabling access; leaving Instagram, locking the phone, pressing Stop, or reaching 30 minutes disables accessibility completely.
- Queued captures are canceled when the session ends. The service never searches background Instagram windows or injects coordinate gestures/global Back actions.
- Profile capture retries briefly when Instagram has not finished rendering the profile header.
- Username extraction accepts profile-shaped accessibility labels, profile descriptions, and Instagram profile URLs.
- Candidate validation rejects common UI labels and metric values such as `posts`, `followers`, and `1.2K followers` instead of treating them as usernames.
- Usernames are normalized case-insensitively. Repeat profile captures update the existing record and preserve its original first-seen timestamp.
- Runs show progress, saved results, and explicit capture or save errors.
- Profile capture refreshes existing records without duplicating their usernames.
- Capture and save failures retain their toast/status messages.
- The main app shows the actual Android accessibility enablement status and provides a complete Stop control in both catalog modes.
- The saved-profile catalog displays the username and its derived Instagram profile URL.
- Search matches usernames, `@username`, and Instagram profile URLs. It shows match counts and a no-match state.
- The search field has keyboard-aware insets: results stay above the keyboard, the catalog remains scrollable while the keyboard is open, and the previous scroll position is restored when it closes.
- The catalog has a fixed-height search field with spacing from the section heading and no decorative empty-state bar.
- Select profiles in the workspace and use Run for profile details, account analysis, reel counts or queued reel URLs.
- The Profile action captures profile details, including About this account, independently of reel collection.
- Expand a saved profile and choose Add reels to paste reel URLs, then select the profile and choose Run → Run reel URLs. Analyze selected accounts performs complete account analysis.
- Reel capture reads likes, comments, reposts, shares, saves, posted date, and UTF-8 caption text from the active reel.
- Reel capture uses Instagram's semantic likes-button action to open **Likes and plays** and reads the plays value there. If Instagram exposes no clickable control, it records an error instead of injecting a screen tap.
- Reel fields are saved independently with a `value` and `error`, so an unreadable field is never silently omitted.

## Capture setup

1. Open dedgram and connect `Documents/dedgram`. Add profiles or import a profile catalog.
2. Select profiles and open **Run**. Choose **Run profile details** or **Analyze selected accounts**. For individual reels, expand a profile, choose **Add reels**, paste its URLs, then select that profile and choose **Run reel URLs**.
3. Enable **dedgram profile and reel capture** in the Android accessibility settings opened by the run, within two minutes. Instagram opens automatically for the selected task.
4. Keep Instagram open while the run collects data. Its progress panel provides a dedicated **Stop** button.
5. When finished, leave Instagram or stop capture from dedgram. The **Capture session** switch reflects Android's actual accessibility state. Return to dedgram to prepare another run.

Google Pay can block payments when it detects unknown apps with active accessibility access. A [reported payment-blocking issue with the original screenshot](issues/2026-10-31-google-pay-payments-blocked/README.md) prompted this change; the [investigation](issues/2026-10-31-google-pay-payments-blocked/INVESTIGATION.md) records evidence and verification limits. Disabling capture reduces this exposure, but does not guarantee that a previously triggered block is cleared. Follow [Google Pay's guidance](https://support.google.com/pay/india/answer/17165523?hl=en) for an existing block.

Reel records are stored at:

```text
Documents/dedgram/reels.json
```

The repository sample format for reel records is [`reel_capture.json`](reel_capture.json).

Reel collection reads the active reel, opens the caption through its accessible control, waits for a stable caption and publication footer, then dismisses that sheet through Instagram's own controls before opening **Likes and plays**. The capture stores the posting label verbatim (including relative ages and any displayed year), its UTC observation time, device timezone and locale; it does not invent an exact publication time. Metrics-sheet dismiss controls are preferred. The tested caption sheet requires one guarded Back action after its text and date match the capture; the reel identity is checked again before reading metrics. No coordinate gestures or background-window searches are used. Unknown selectors, unexposed metrics, and unsuccessful panel transitions remain explicit field errors. Owner-only likes are identified separately from extraction failures. A missing count is never assumed to be zero; an explicit empty comments message may establish zero comments.

The service captures only when the active accessibility root belongs to Instagram. Profile capture saves the fields described below; reel capture saves captions, dates, and visible metrics. Profile capture takes a screenshot during the selected run to crop the visible avatar; the full screenshot exists only in memory and is discarded. It does not collect other apps' text, screenshots, or direct messages.

## Catalog storage

### Complete analysis (2.6.0)

Version 2.6.1 confines About-page scrolling to its visible content container. Instagram's outer navigation pager is never used to inspect account fields; short About pages need no scroll. Invisible screens cannot supply profile selectors or receive capture actions. The copied-link focus window allows six seconds for Android/Instagram animations while still requiring a fresh clipboard timestamp.

Choose **Analyze selected accounts** from dedgram’s Run menu. The run opens the profile, captures its details, opens that account's Reels tab, returns a previously scrolled grid toward its beginning, opens the first reel, then repeatedly invokes the existing full reel capture and pages forward using Instagram's accessibility actions. Displayed ordering is retained, including pinned items. No production coordinate gestures are used.

The progress panel shows the account, saved records and reused/fresh capture counts; its dedicated Stop button ends the capture session. Profile, individual-reel, pending-queue and complete-analysis workflows are serialized. A changed owner, ad interruption, access gate, save failure, unknown navigation state or unsupported next action stops the analysis with partial progress. Previous valid reel records remain saved and are updated by canonical shortcode on a later run. A later run starts at the first reel and reuses saved blocks after checking their entry and exit URLs, as described above.

Each accepted reel is saved durably before incrementing the count. `profiles.json` stores `complete_analysis` checkpoints with `captured_count`, unique `captured_shortcodes`, `visited_positions`, field-error count, status, phase and timestamps. For example, stopping while reel 8 is being processed after seven successful saves retains seven records and a partial count of seven. The current unfinished reel is not counted. Closing Instagram, locking the phone, Stop and the existing 30-minute session deadline all preserve partial state.

`complete_analysis.total_reels` and profile `reels_count` stay null until the end is verified. End verification requires the known terminal position in the viewer's accessibility collection, every position covered by saved canonical reel identities, unchanged account/reel observations, no visible loading state, and repeated observations with no next action. A false-returning next action alone cannot prove completion. Instagram may report an action accepted even at the end, so its return value is never used alone. An explicit empty Reels grid is verified on separate observations before saving zero. Missing proof leaves the total unknown.

A verified inventory total and capture completeness are separate: `scan_complete: true` can retain a confirmed total while `status: partial` reports profile or reel field errors. Only a verified end plus successful requested captures earns `status: complete`. Collapsed profile rows show either the verified total or a clearly labeled captured count; expanded rows show analysis state, partial/total count, errors and observation time. A process interruption leaves unfinished metadata rather than claiming a completed scan.

The controller keeps only shortcodes and positions in memory; large reel payloads remain in the existing reel store. Reopening a reel after Stop can restore an old Share, caption or metrics panel. A matching account and collection position are verified before dismissing such a known panel; unknown panels stop the run. Research and phone validation are recorded in `research/complete-analysis-2026-11-15.md`.

### Automatic reel URLs (2.5.4)

Ordinary reel-icon captures now open Instagram's Share → Copy link controls automatically before collecting caption and metrics. The app reads only a fresh copied link, normalizes it to `https://www.instagram.com/reel/<shortcode>/`, discards query parameters/fragments, and verifies the original author/caption/count observations before continuing. No manual copy or additional user tap is needed. Expanded reel entries show the canonical URL and an **Open reel** action.

Ordinary icon captures skip reels explicitly identified by Instagram as sponsored ads. Ad-specific caption/metrics layouts are outside this feature.

Android restricts clipboard reads to focused apps. A short-lived accessibility overlay requests focus solely to read the freshly copied link, then returns focus to Instagram. Only this owned overlay and its bounded focus-restoration transition are exempted from the foreground stop check; foreign-app content is not read. The clipboard read requires Android 8 or newer to verify its timestamp. The copied link replaces the clipboard's prior content, as Instagram's Copy link action normally does. Share recipients and unrelated clipboard text are never saved.

Reel JSON retains `url` and `shortcode` and now includes nullable `url_error` and `url_observation` with the copy/verification times and source. Missing controls, stale clipboard content, invalid or ambiguous destinations and changed reel identity remain explicit errors. Failed verification never attaches a copied URL to another reel. Existing legacy records remain readable; they do not acquire invented URLs. Queued captures retain their already-canonical requested URLs and do not open Share. Canonical shortcodes also let later captures update the same known reel.

The Android catalog is stored at the user-visible shared path:

```text
Documents/dedgram/profiles.json
```

Each saved entry preserves the captured username, its normalized username, and the first-seen timestamp. Version 2 captures also contain profile details and field availability. Existing username-only records remain readable and can be upgraded with another profile tap. The app derives the displayed `instagram.com/<username>/` URL from the normalized username. The file is outside private app storage, so it remains user-visible and normally survives an app uninstall.

### Profile details capture (2.5.0)

In 2.5.1, the profile catalog displays the captured avatar and each saved field directly below its username, with capture/finish/first-saved times in the device's local timezone. Verified unavailable fields say **Not shown**; extraction failures show **Failed** and their reason in red. Counts keep zero values and label rounded displays. **Show saved header** expands the original header text. Failed refreshes offer **Show previous successful capture**, keeping earlier observations separate from the latest failed attempt. Older username-only entries keep their existing prompt to capture details.

Open a profile at its header and tap the alien control once. Leave Instagram open until the status banner finishes; no other user taps are needed. The app verifies two stable header observations, expands a truncated bio, captures the avatar, opens Options then About this account, reads the stable account details, and returns using Instagram's Back control. If the Former usernames row has no readable count, it automatically opens that detail screen, verifies the matching account's count, then returns through About to the profile. Only a verified Options menu without About uses one guarded global Back. Reel URLs and reel details are outside this action.

Saved fields are `posts_count`, `followers_count`, `following_count`, `profile_header_text`, `fetched_at`, `bio`, `display_name`, `category`, `account_based_in`, `date_joined`, `profile_picture`, and `former_usernames_count`. `about_text` preserves the account panel evidence. The avatar is a PNG crop encoded as base64 inside `profile_picture`, with dimensions and `source: visible_header_crop`; it is not an original-resolution download or a guessed URL. Avatar capture requires Android 11 or newer. Profile-header identity and avatar bounds are checked before and after the screenshot.

Each field has `field_availability.<field>` with `status`, `evidence`, `observed_at`, and `error`:

- `available`: the value was read from the verified UI.
- `not_shown`: explicit Not shared text or a verified absent optional row; null values are unknown, never zero. A rounded posts count cannot establish an exact count: `posts_count` stays null and the displayed metric is retained as `posts_count_displayed`. Rounded followers/following retain `raw` and `approximate`.
- `failed`: unreadable visible values, unknown layout, failed expansion, screenshot failure, interrupted navigation, or unverified absence. These errors must be retried or inspected; they are never converted into unavailable data.

`capture_status: complete` means all requested Android profile fields are either captured or verified not shown. It does not mean the collector's profile-level completion rule (which includes the reel inventory) has been satisfied. Any extraction or navigation failure sets `capture_status: failed`, saves the diagnostic record and displays a red failure banner plus catalog warning. The banner also works when Android suppresses app toasts. A failed refresh preserves a previous successful capture under `last_successful_capture`.

Profile capture and reel capture cannot run simultaneously. Leaving Instagram or ending a session cancels pending work and saves a failed attempt when a profile has already been identified. Profile storage uses the existing scoped folder grant when available, keeps a private last-good backup, refuses malformed input files, and verifies writes. Research and connected-device evidence is in [profile capture investigation](research/profile-details-capture-2026-11-15.md).

## Build and test

Requirements: JDK 17, Android SDK platform 36, and Build Tools 36.

```powershell
cd app
.\gradlew.bat :app:testDebugUnitTest
.\gradlew.bat :app:assembleDebug
.\gradlew.bat :app:assemblePreview
.\gradlew.bat :app:assembleRelease
```

Debug, optimized preview, and optimized release APKs are written under:

```text
app/build/outputs/apk/
```

Optimized APKs are the default delivery format for Android apps in this repository. The preview build enables R8 code shrinking and resource shrinking, is non-debuggable, and uses the persistent project-local `app/debug.keystore`, matching mp3fy's release workflow. The keystore is intentionally ignored by Git; keep a secure backup and copy that same file when building on another machine. Gradle fails if it is missing instead of silently generating a different signing key. A successful preview build also refreshes the repository artifact at `app/dedgram.apk`. Debug builds are reserved for development and tests. To install the optimized preview build on a connected device:

```powershell
adb install -r -d app\build\outputs\apk\preview\app-preview.apk
```

On Linux/macOS, use `bash gradlew` instead of `.\gradlew.bat`; the equivalent install command from `app/` is `adb install -r -d app/build/outputs/apk/preview/app-preview.apk`.

If signing certificates differ, first copy and verify the whole phone workspace before uninstalling. `Documents/dedgram` survives app removal, but app settings and its persisted folder grant do not. Reinstall, reconnect that exact folder in the document picker, and verify the restored profile/reel counts. Reinstalling an APK can cause Android to reset the accessibility-service toggle. Upgrades remove the general overlay permission; the current app does not use a previous overlay grant. If a prepared run does not start after reinstalling, check dedgram in Accessibility settings again.

## Platform limitation

A user-enabled `AccessibilityService` is required for this capture workflow. Its XML event filter includes only Instagram. A 250 ms session watchdog checks the active root's package without traversing foreign-app content, since the package filter suppresses other apps' events. A foreign/unknown foreground after Instagram ends the session. Screen-off/lock checks also stop capture. Each start requires a single-use request from the app, consumed before connecting, so service restarts cannot silently start another session. Accessibility disablement is asynchronous, so verify OFF before opening payment apps. This is not a bypass of payment-app security checks.

Instagram can change its UI structure and accessibility labels. If the profile header is ambiguous, inaccessible, or not yet rendered, dedgram refuses to guess and reports a capture failure instead.

### One-tap capture evidence (2.3.0)

`date_posted.value` preserves the displayed publication label. `publication_observation` stores `raw_text`, UTC `observed_at`, `observed_at_epoch_ms`, device `timezone`, `locale` and source. `exact_publication_time` stays null unless separately established; the app does not assume a year for labels without one or a rounding rule for relative ages. `caption_expanded` records successful expanded-caption verification, `likes_availability: owner_only` records explicit hidden-count evidence, and `navigation_error` records a failed sheet verification. Existing JSON records remain readable.

The app cannot guarantee fields Instagram does not expose. In particular, some reels expose no share/repost/save count, and ordinary FYP accessibility nodes may expose no reel URL/shortcode. Those captures do not gain a fabricated link or count. Exact shortcode matching remains unavailable in that case; timestamp-based record identity prevents overwriting a different reel.

## Pending reel queue (2.4.0)

Put a UTF-8 JSON document at `Documents/dedgram/pending_reels.json`. See [`pending_reels.example.json`](pending_reels.example.json). Use an object containing a `reels` array; each entry has an Instagram reel `url` and initially `status: null`. `expected_account` is recommended so a changed account or unrelated screen cannot silently supply a queued result. A top-level array is also accepted. Duplicate canonical URLs, invalid destinations and unsupported statuses are rejected before the run. Additional entry and document metadata is preserved.

In **REEL COLLECTION**, the queue card shows pending and total counts next to **START / RESUME**. Choose the exact **Documents/dedgram** folder once in Android's document picker and allow access. This persisted folder grant lets the app update computer-created files with their exact names; no broad storage permission is requested. If capture is off, Start/resume requests a fresh accessibility session. Enable the service when prompted; the first pending URL then opens in Instagram automatically. Do not press Back or switch apps during the run.

The runner opens one URL, waits for a stable matching account/render, invokes the existing caption/date/metrics capture pipeline, saves the result to the exact `reels.json`, verifies it, and only then checkpoints that queue entry. Saved records have the requested URL/shortcode and an explicit identity source; ordinary Instagram accessibility UI may not independently expose a shortcode, so the source distinguishes deep-link/account/render checks from directly exposed link data.

| Status | Meaning |
| --- | --- |
| `null` | Eligible for collection |
| `collected` | Requested fields captured or explicitly resolved, such as owner-only likes |
| `partial` | Result saved, with one or more requested fields still unreadable |
| `failed` | Load, identity or capture could not be verified |
| `deleted` | Instagram explicitly reported the reel unavailable; deletion versus archiving is not established |
| `needs_review` | An age, sensitive-content, login or other access gate needs inspection |
| `rate_limited` | A visible HTTP 429/throttle message stopped the run |

Each attempted entry receives `updated_at`, `captured_at` and an optional diagnostic `detail`. Only null-status entries are automatically attempted. To retry an earlier result, deliberately reset its status to JSON null; the result store de-duplicates by shortcode and preserves older valid field observations when the latest capture fails to replace them. Reused values carry their original capture time in `retained_observations`.

The Instagram queue overlay shows attempted progress and acts as **Stop**. Opening dedgram, leaving Instagram, locking the phone, expiry or Stop ends the existing capture session and pauses the batch; resume uses the saved statuses. During a queued deep-link transition only, an unknown active window is tolerated for at most eight seconds without traversing or acting on it. Other app foregrounds and the existing session deadlines still stop capture. A repeated caption alone is not used as a new-reel identity: visible metric observations also contribute to the render-change check.

In 2.7.1, an unverified load timeout or changed reel/account is saved as failed and skipped without retry. Per-reel access warnings are saved for review and skipped when they cannot be dismissed. Visible throttling/429 and login/security checkpoints still stop the batch immediately, as do storage failures, explicit Stop and session boundaries. Unfinished capture callbacks are cancelled before advancing; unrelated on-screen metrics are not attributed to the requested URL. An empty or timed-out page is never marked deleted. The app reads visible Instagram UI and cannot inspect hidden HTTP responses in Instagram's network stack. Completed and failed queue entries are not retried automatically after a restart.

The collection and analysis overlays use a compact charcoal progress panel with a dedicated Stop button. Only that button stops capture; tapping the status text does not.

Results and queue updates keep last-good private backups before replacing their documents. Invalid or unwritable documents stop the run rather than silently starting an empty collection. Computer edits while a run is active are discouraged; a removed active URL stops checkpointing rather than overwriting the changed queue.

MediaStore's legacy path is still supported for ordinary captures without a folder grant, but renamed output files are rejected. Queue runs use the granted exact documents to avoid `reels (1).json` collisions.

In 2.4.1, the exact **Sensitive content / See reel** interstitial is handled with one semantic tap per queued reel, followed by verification that normal reel content loads. A persistent warning, missing control, age verification or login gate still stops for review. Rate-limit messages take priority and are never dismissed or retried. During live testing, do not use standard `uiautomator dump`: its automation connection suppresses other accessibility services. Monitor with file pulls, logs and screenshots instead.

In 2.4.2, a missing comments/reposts/shares/saves count can be resolved as `metric_availability.<field>.status: not_exposed` only when the exact action control and its next control bound an empty count region on two matching-account reel observations at least 500 ms apart, and caption/date plus likes/plays capture succeeds. Evidence records both observation times, the control boundary and the verification source. A present count or placeholder that cannot be parsed, missing controls, identity uncertainty, failed panel or navigation error remains partial. Explicit owner-only likes remain resolved separately. “Not exposed” describes the observed Android UI; it does not assert that Instagram can never expose the metric elsewhere. Historical partials without this evidence are not automatically upgraded. Earlier valid numbers remain visible with retained-observation timestamps, and existing record metadata is preserved when rewriting the file.
