import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, captureProfile, discover, captureItem, saveProfilePicture } from './browser.mjs';
import { itemAnalysisHandled, normalizeReelDate, exactPostCount, gridCount, gridCountError, itemFromSnapshot, now, postCountError, profileFromSnapshot, profileHeaderComplete, profileLevelComplete } from './model.mjs';
import { paths, readJson, writeJson, writeSnapshot, mergeDiscoveryItems, mergeItem, mergeProfile, syncGridViews } from './store.mjs';
import { writeReport } from './report.mjs';
import { createCoverCollector, coverStatus } from './batch.mjs';
import { mergeReelGridHistory } from '../../website/lib/saved-observations.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const flags = new Set(process.argv.slice(2));
const index = await readJson(resolve(root, '..', 'data', 'database', 'profiles', 'index.json'));
const requestedUsername = process.argv.find((arg) => arg.startsWith('--username='))?.slice(11);
const username = index?.profile_keys?.find((key) => key.toLowerCase() === requestedUsername?.toLowerCase());
if (!username || !/^[A-Za-z0-9._]{1,30}$/.test(username)) {
  throw new Error('Select an Instagram username present in data/database/profiles/index.json.');
}
const path = paths(root, username);
const gridEngagementVersion = 2;
const log = (value) => console.log(`[${new Date().toLocaleTimeString('en-GB')}] ${value}`);

async function files() {
  return {
    profile: await readJson(path.profile),
    discovery: await readJson(path.discovery, {}),
    items: (await readJson(path.items, [])).map(normalizeReelDate),
    run: await readJson(path.run, {})
  };
}

async function snapshot(phase, data) {
  try {
    const directory = await writeSnapshot(path, { username, phase, ...data });
    log(`Saved ${phase} history snapshot: ${directory}`);
  } catch (error) {
    log(`Could not save ${phase} history snapshot: ${error.message}`);
  }
}

function progressState({ task, label, action, completed = 0, total = null, currentItem = null, detail = null }) {
  const boundedTotal = Number.isFinite(total) ? Math.max(0, total) : null;
  const boundedCompleted = Math.max(0, completed || 0);
  return {
    task, label, action, completed: boundedCompleted, total: boundedTotal,
    percent: boundedTotal === null ? null : boundedTotal === 0 ? 100 : Math.min(100, Math.round(boundedCompleted / boundedTotal * 100)),
    remaining: boundedTotal === null ? null : Math.max(0, boundedTotal - boundedCompleted),
    current_item: currentItem, detail, updated_at: now()
  };
}

async function collect() {
  const refresh = flags.has('--refresh');
  const headless = flags.has('--headless');
  const profileOnly = flags.has('--profile-only');
  const headerOnly = flags.has('--header-only');
  const reelGridOnly = flags.has('--reel-grid-only');
  const bottomUp = flags.has('--bottom-up');
  if (bottomUp && !reelGridOnly) throw new Error('--bottom-up requires --reel-grid-only.');
  const skipProfile = flags.has('--skip-profile');
  if ([profileOnly, headerOnly, reelGridOnly].filter(Boolean).length > 1) throw new Error('Choose one collection stage.');
  if (profileOnly && (flags.has('--reels-only') || skipProfile)) throw new Error('--profile-only cannot be combined with reel flags.');
  if (headerOnly && (flags.has('--reels-only') || skipProfile)) throw new Error('--header-only cannot be combined with reel flags.');
  if (reelGridOnly && (flags.has('--reels-only') || skipProfile)) throw new Error('--reel-grid-only cannot be combined with reel flags.');
  if (skipProfile && !flags.has('--reels-only')) throw new Error('--skip-profile requires --reels-only.');
  const kinds = profileOnly || headerOnly || reelGridOnly ? [] : flags.has('--reels-only') ? ['reel'] : ['post', 'reel'];
  const discoveryKinds = headerOnly ? [] : profileOnly || reelGridOnly ? ['reel'] : kinds;
  const limitArg = process.argv.find((arg) => arg.startsWith('--limit='));
  const limit = limitArg ? Number(limitArg.slice(8)) : Infinity;
  if (!Number.isInteger(limit) && limit !== Infinity || limit < 0) throw new Error('--limit must be a nonnegative integer.');
  let { profile, discovery, items, run } = await files();
  if (profile?.excluded_from_collection || run.excluded_from_collection || profile?.excluded_from_analysis || run.excluded_from_analysis) {
    log(`Skipping @${username}: ${profile?.resolution_note || run.resolution_note || 'Profile excluded from analysis.'}`);
    return;
  }
  if (skipProfile && !profileLevelComplete(profile, discovery)) throw new Error(`Collect an exact @${username} post count and a complete reel count before running reels only.`);
  const hadPreviousState = profile !== null || items.length > 0 || Object.keys(discovery).length > 0 || Object.keys(run).length > 0;
  if (hadPreviousState) await snapshot('before', { profile, discovery, items, run });
  const initialTask = skipProfile || reelGridOnly ? 'reel_grid' : 'profile';
  const initialProgress = initialTask === 'profile'
    ? progressState({ task: 'profile', label: 'Profile details', action: 'Reading the profile header, account details and exact post count', total: 1, detail: 'Preparing profile page' })
    : progressState({ task: 'reel_grid', label: 'Reel URL discovery', action: 'Finding every reel URL in the profile grid', total: 1, detail: 'Preparing reel grid scan' });
  items = items.map(normalizeReelDate);
  await writeJson(path.items, items);
  run = { ...run, started_at: now(), updated_at: now(), status: 'running',
    phase: skipProfile || reelGridOnly ? 'reel discovery' : 'profile',
    scope: headerOnly ? ['profile'] : reelGridOnly ? ['reel_grid'] : profileOnly ? ['profile', 'reel_grid'] : skipProfile ? kinds : ['profile', ...kinds],
    current_url: null, error: null, progress: initialProgress };
  await writeJson(path.run, run);
  const saveProgress = async (value) => {
    const updatedAt = now();
    run = { ...run, updated_at: updatedAt, progress: { ...progressState(value), updated_at: updatedAt } };
    await writeJson(path.run, run);
  };
  let context;
  let covers;
  let profileStageComplete = skipProfile;
  try {
    const engagementScanCurrent = discovery.reel?.engagement_scan_complete === true
      && discovery.reel.engagement_scan_version === gridEngagementVersion;
    const needsCovers = profileOnly && (await coverStatus(username, discovery.reel?.items || [])).missing.length > 0;
    const needsReelGrid = discoveryKinds.includes('reel') && (refresh || gridCount(discovery.reel) === null
      || (profileOnly && !engagementScanCurrent) || needsCovers);
    const strictHeadless = process.env.DEDGRAM_STRICT_HEADLESS === '1';
    if (headless && needsReelGrid && !strictHeadless) log('Opening a visible browser so a rate-limited reel grid can remain available for manual inspection.');
    const launched = await launch(root, { headless: headless && (!needsReelGrid || strictHeadless) });
    context = launched.context;
    const page = launched.page;
    if (!skipProfile && !reelGridOnly) {
      await saveProgress({ task: 'profile', label: 'Profile details', action: 'Reading the profile header, account details and exact post count', total: 1, detail: 'Opening profile page' });
      log(`Collecting ${username} profile`);
      const savedUrl = typeof profile?.url === 'string' && /^https?:\/\//i.test(profile.url) ? profile.url : null;
      const target = savedUrl || `https://www.instagram.com/${username}/`;
      const snapshot = await captureProfile(page, target);
      if (snapshot.profile_picture_url) {
        try { await saveProfilePicture(page, path.profilePicture); }
        catch (error) { log(`Profile picture was visible but could not be cached: ${error.message}`); }
      }
      const currentUsername = new URL(target).pathname.split('/').filter(Boolean)[0] || username;
      const previousUsername = profile?.current_username || profile?.username || username;
      const observedAt = now();
      const usernameHistory = Array.isArray(profile?.username_history) && profile.username_history.length
        ? profile.username_history.map((entry) => ({ ...entry }))
        : [{ username: currentUsername, role: 'current username', first_seen_at: profile?.fetched_at || observedAt }];
      if (currentUsername !== previousUsername) {
        for (const entry of usernameHistory) if (entry.username === previousUsername) {
          entry.role = 'previous username';
          entry.last_seen_at = observedAt;
        }
        if (!usernameHistory.some((entry) => entry.username === currentUsername)) {
          usernameHistory.push({ username: currentUsername, role: 'current username', first_seen_at: observedAt });
        }
      }
      const current = { ...profileFromSnapshot(username, snapshot), url: `https://www.instagram.com/${currentUsername}/`, current_username: currentUsername,
        username_history: usernameHistory, username_change_observed_at: currentUsername !== previousUsername
          ? observedAt : profile?.username_change_observed_at || null };
      profileStageComplete = profileHeaderComplete(current) && exactPostCount(current) !== null;
      profile = mergeProfile(profile, current);
      await writeJson(path.profile, profile);
      await saveProgress({ task: 'profile', label: 'Profile details', action: 'Reading the profile header, account details and exact post count', completed: 1, total: 1,
        detail: profileStageComplete ? 'Profile details extracted' : 'Profile details extracted with missing fields' });
      if (!profileStageComplete) log(`Profile details are incomplete: ${postCountError(current)}`);
    } else log(`Using saved ${username} profile details`);
    if (profileOnly) covers = await createCoverCollector(page, username);
    for (const kind of discoveryKinds) {
      run = { ...run, phase: `${kind} discovery`, updated_at: now() };
      await saveProgress({ task: `${kind}_grid`, label: `${kind === 'reel' ? 'Reel' : 'Post'} URL discovery`, action: `Finding every ${kind} URL in the profile grid`, total: 1,
        detail: 'Preparing grid scan' });
      const gridEngagement = profileOnly && kind === 'reel';
      if (gridCount(discovery[kind]) !== null && !refresh
        && (!gridEngagement || engagementScanCurrent) && !needsCovers) {
        await saveProgress({ task: `${kind}_grid`, label: `${kind === 'reel' ? 'Reel' : 'Post'} URL discovery`, action: `Finding every ${kind} URL in the profile grid`, completed: 1, total: 1,
          detail: `Using saved grid with ${discovery[kind].items.length} URLs` });
        log(`Using saved ${kind} grid`); continue;
      }
      if (kind === 'post' && profile.posts_count?.value === 0 && !profile.posts_count?.approximate) {
        discovery.post = { items: [], complete: true, error: '', attempted_at: now(), source: 'profile_post_count' };
        await writeJson(path.discovery, discovery);
        await saveProgress({ task: `${kind}_grid`, label: 'Post URL discovery', action: 'Finding every post URL in the profile grid', completed: 1, total: 1,
          detail: 'Profile has exactly zero posts' });
        log('Post count is exactly zero; post grid is empty');
        continue;
      }
      log(`Scanning ${kind} grid`);
      const previousGrid = discovery[kind];
      const verifiedUrls = new Set(previousGrid?.complete ? previousGrid.items.map(item => item.url) : []);
      const result = await discover(page, profile?.url || username, kind, async (found, complete, error = '', scan = {}) => {
        const preserveVerifiedGrid = gridEngagement && !refresh && !complete && previousGrid?.complete
          && found.every(item => verifiedUrls.has(item.url));
        discovery[kind] = {
          ...(kind === 'reel' && previousGrid?.historical_items ? { historical_items: previousGrid.historical_items } : {}),
          items: mergeDiscoveryItems(discovery[kind]?.items || [], found, complete),
          complete: preserveVerifiedGrid || complete,
          error: preserveVerifiedGrid ? previousGrid.error : error,
          attempted_at: preserveVerifiedGrid ? previousGrid.attempted_at : now(),
          ...(gridEngagement ? { engagement_scan_complete: complete, engagement_scan_version: gridEngagementVersion,
            engagement_scan_error: error || null } : {})
        };
        if (kind === 'reel' && complete && previousGrid) {
          discovery[kind] = mergeReelGridHistory(discovery[kind], [previousGrid]);
        }
        await writeJson(path.discovery, discovery);
        if (covers && kind === 'reel') await covers.onProgress(found);
        await saveProgress({ task: `${kind}_grid`, label: `${kind === 'reel' ? 'Reel' : 'Post'} URL discovery`, action: `Finding every ${kind} URL in the profile grid`,
          completed: found.length, total: null, detail: error || (scan.phase === 'seeking_bottom' ? `Seeking bottom: scroll ${Math.round(scan.scroll_y)}/${Math.round(scan.scroll_height)}; URL collection deferred` : `${found.length} ${kind} URLs found so far`) });
      }, { bottomUp, gridEngagement, gridCovers: Boolean(covers), ...(bottomUp ? { pauseMs: 1000 } : {}) });
      await saveProgress({ task: `${kind}_grid`, label: `${kind === 'reel' ? 'Reel' : 'Post'} URL discovery`, action: `Finding every ${kind} URL in the profile grid`, completed: 1, total: 1,
        detail: result.complete ? `Grid scan complete — ${result.items.length} ${kind} URLs found` : `${result.items.length} ${kind} URLs saved; scan incomplete` });
      log(result.complete ? `${kind}: ${result.items.length} confirmed` : `${kind} count unavailable: ${result.error}`);
      if (/\b429\b|rate limit|too many requests/i.test(result.error || '')) throw new Error(result.error);
    }
    if (covers) {
      await covers.finish();
      const status = await coverStatus(username, discovery.reel?.items || []);
      log(`Reel covers: ${status.saved}/${status.total} saved`);
      if (status.missing.length) throw new Error(`Reel covers missing for ${status.missing.length} of ${status.total} saved reels.`);
    }
    const queued = new Map();
    for (const kind of kinds) for (const item of discovery[kind]?.items || []) queued.set(item.url, item);
    const existing = new Map(items.map((item) => [item.url, item]));
    for (const item of queued.values()) {
      const old = existing.get(item.url);
      if (old) existing.set(item.url, syncGridViews(old, item, discovery[item.kind]?.attempted_at || now()));
      else existing.set(item.url, { ...item, status: 'pending' });
    }
    items = [...existing.values()];
    await writeJson(path.items, items);
    const workItems = [...queued.values()].filter((item) => refresh || !itemAnalysisHandled(existing.get(item.url)));
    if (workItems.length) {
      await saveProgress({ task: 'item_details', label: 'Reel details', action: 'Opening reel pages and extracting dates, captions, views, likes and comments',
        total: workItems.length, detail: `${workItems.length} reel page${workItems.length === 1 ? '' : 's'} queued` });
    }
    let attempted = 0;
    for (const item of queued.values()) {
      const old = existing.get(item.url);
      if (!refresh && itemAnalysisHandled(old)) continue;
      if (attempted >= limit) break;
      attempted++;
      run = { ...run, phase: 'item details', current_url: item.url };
      await saveProgress({ task: 'item_details', label: 'Reel details', action: 'Extracting date, caption, views, likes and comments from the current reel',
        completed: attempted - 1, total: workItems.length, currentItem: { index: attempted, total: workItems.length, kind: item.kind, shortcode: item.shortcode, url: item.url },
        detail: `Opening ${item.kind} ${item.shortcode || item.url}` });
      run = { ...run, phase: 'item details', current_url: item.url, updated_at: now() };
      await writeJson(path.run, run);
      log(`${attempted}: ${item.kind} ${item.shortcode}`);
      try {
        const capture = await captureItem(page, item);
        const result = itemFromSnapshot(item, { ...capture, grid_views_raw: item.grid_views_raw });
        existing.set(item.url, { ...mergeItem(old, result), last_error: null, last_attempt_at: now() });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        existing.set(item.url, { ...old, ...item,
          status: error.accessIssue ? 'needs_review' : old?.status === 'complete' || old?.status === 'partial' ? old.status : 'failed', last_error: message,
          ...(error.accessIssue ? { access_review: error.accessIssue } : {}),
          last_attempt_at: now(), attempts: (old?.attempts || 0) + 1 });
        log(`Item issue: ${message}`);
        if (/\b429\b|rate limit|too many requests|throttl|login|checkpoint|temporary limit/i.test(message)) throw error;
      }
      items = [...existing.values()];
      await writeJson(path.items, items);
      run = { ...run, current_url: null };
      await saveProgress({ task: 'item_details', label: 'Reel details', action: 'Opening reel pages and extracting dates, captions, views, likes and comments',
        completed: attempted, total: workItems.length, detail: `${attempted} of ${workItems.length} reel page${workItems.length === 1 ? '' : 's'} processed` });
      await new Promise((done) => setTimeout(done, 1600));
    }
    const complete = (reelGridOnly || profileStageComplete) && discoveryKinds.every((kind) => gridCount(discovery[kind]) !== null)
      && (!profileOnly || discovery.reel?.engagement_scan_complete === true)
      && [...queued.keys()].every((url) => itemAnalysisHandled(existing.get(url)));
    const gridErrors = discoveryKinds.filter((kind) => gridCount(discovery[kind]) === null)
      .map((kind) => `${kind} grid: ${gridCountError(discovery[kind])}`);
    if (profileOnly && discovery.reel?.complete && discovery.reel.engagement_scan_error) {
      gridErrors.push(`reel grid engagement: ${discovery.reel.engagement_scan_error}`);
    }
    run = { ...run, phase: 'done', current_url: null, updated_at: now(), status: complete ? 'complete' : 'partial',
    error: gridErrors.join(' | ') || (!reelGridOnly && !profileStageComplete
        ? postCountError(profile) || 'Profile header counts are incomplete.' : null) };
    if (run.progress) run.progress = progressState({ ...run.progress,
      completed: complete && run.progress.total !== null ? run.progress.total : run.progress.completed,
      total: run.progress.total ?? run.progress.completed, currentItem: null,
      detail: complete ? 'Stage complete' : 'Stage finished with review required' });
    await writeJson(path.run, run);
    await writeReport(path, profile, discovery, items, run);
    await snapshot('after', { profile, discovery, items, run });
    log(headerOnly ? `Done: Instagram posts ${exactPostCount(profile) ?? `error (${postCountError(profile)})`}. Report: ${path.report}`
      : reelGridOnly ? `Done: reel URLs ${gridCount(discovery.reel) ?? `error (${gridCountError(discovery.reel)})`}. Report: ${path.report}`
      : profileOnly ? `Done: Instagram posts ${exactPostCount(profile) ?? `error (${postCountError(profile)})`}, reels ${gridCount(discovery.reel) ?? `error (${gridCountError(discovery.reel)})`}. Report: ${path.report}`
      : `Done: ${items.length} items. Report: ${path.report}`);
  } catch (error) {
    if (context?.rateLimitError) error = new Error(context.rateLimitError);
    run = { ...run, status: 'blocked', updated_at: now(), error: error instanceof Error ? error.message : String(error),
      browser_left_open: Boolean(context?.preserveReelGridOnRateLimit) };
    if (run.progress) run.progress = { ...run.progress, current_item: null, detail: `Blocked: ${run.error}`, updated_at: run.updated_at };
    try { await writeJson(path.run, run); }
    catch (saveError) { log(`Could not save failure status: ${saveError.message}`); }
    try { await writeReport(path, profile, discovery, items, run); }
    catch (saveError) { log(`Could not save failure report: ${saveError.message}`); }
    await snapshot('after', { profile, discovery, items, run });
    throw error;
  } finally {
    try { if (covers) await covers.finish(); }
    finally {
      if (context?.preserveReelGridOnRateLimit) {
        log('REEL_GRID_BROWSER_LEFT_OPEN: Collection stopped. The scrolled tab is preserved for manual inspection. Close this browser before starting another collector run.');
      } else if (context) await context.close();
    }
  }
}

try {
  await collect();
} catch (error) {
  console.error(error);
  process.exitCode = 1;
}
