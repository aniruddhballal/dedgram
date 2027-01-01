import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readProfileList } from '../src/store.mjs';
import { knownCountry } from '../../website/lib/saved-observations.mjs';

const repo = resolve(process.argv[2] || fileURLToPath(new URL('../..', import.meta.url)));
const collectorDir = join(repo, 'collector', 'data');
const profilesDir = join(repo, 'data', 'database', 'profiles');
const reelsDir = join(repo, 'data', 'database', 'content', 'reels');
const metaPath = join(repo, 'data', 'database', 'meta.json');
const catalogPath = join(repo, 'data', 'dedgram-catalog.json');
const indexPath = join(profilesDir, 'index.json');

async function readJson(file, fallback) {
  try { return JSON.parse(await readFile(file, 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return fallback; throw error; }
}

async function writeIfChanged(file, value) {
  const next = JSON.stringify(value, null, 2) + '\n';
  const previous = await readFile(file, 'utf8').catch(error => {
    if (error.code === 'ENOENT') return null;
    throw error;
  });
  if (previous?.replaceAll('\r\n', '\n') === next) return false;
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, next, 'utf8');
  return true;
}

function isNewer(source, existing) {
  if (!source) return false;
  if (!existing) return true;
  const sourceTime = Date.parse(source), existingTime = Date.parse(existing);
  return Number.isNaN(existingTime) || (!Number.isNaN(sourceTime) && sourceTime >= existingTime);
}

function mirrorProfile(previous, profile, discovery, run) {
  const next = { ...previous, username: profile.username, url: profile.url || previous?.url,
    status: previous?.status || (profile.fetched_at ? 'Collected' : 'Pending') };
  if (isNewer(profile.fetched_at, previous?.last_fetched_at)) {
    const names = { bio: 'bio', display_name: 'display_name', account_based_in: 'country', date_joined: 'date_joined',
      followers_count: 'followers_count', following_count: 'following_count', category: 'category',
      former_usernames_count: 'former_usernames_count', profile_picture_url: 'profile_picture_url' };
    for (const [source, target] of Object.entries(names)) if (profile[source] != null) next[target] = profile[source];
    const countries = [...new Set([previous?.country, ...(previous?.observed_countries || []), next.country].filter(knownCountry))];
    if (!knownCountry(next.country) && countries.length) next.country = countries[0];
    if (countries.length > 1) next.observed_countries = countries;
    if (profile.posts_count) next.posts_count = profile.posts_count.raw ?? profile.posts_count.value;
    next.last_fetched_at = profile.fetched_at;
    next.profile_text = profile.raw?.header_text || previous?.profile_text || '';
    next.about_text = profile.raw?.about_text || previous?.about_text || '';
    if (!['Deleted or username changed', 'Excluded'].includes(next.status)) next.status = 'Collected';
  }
  const reel = discovery?.reel || {};
  next.collector_sync = {
    profile_fetched_at: profile.fetched_at || previous?.collector_sync?.profile_fetched_at || null,
    reel_grid_count: Array.isArray(reel.items) ? reel.items.length : 0,
    reel_grid_complete: reel.complete ?? null,
    reel_grid_error: reel.error || null,
    reel_grid_attempted_at: reel.attempted_at || null,
    run_status: run.status || null,
    run_updated_at: run.updated_at || null,
    run_error: run.error || null
  };
  return next;
}

function reelRecordFromItem(old, item, username) {
  const record = { ...old, url: item.url, shortcode: item.shortcode, kind: item.kind || 'reel',
    account: item.observed_owner_username || username, caption: item.caption ?? old?.caption ?? null,
    last_fetched_at: item.fetched_at || old?.last_fetched_at || null,
    fetch_status: item.android_capture_complete === false ? 'Incomplete' : 'Collected',
    status: item.status || old?.status || null,
    android_capture_complete: item.android_capture_complete,
    publication_observation: item.publication_observation || old?.publication_observation || null,
    raw: item.raw || old?.raw || null,
    fetch_errors: Object.entries(item.raw?.android_capture || {}).filter(([, value]) => value?.error)
      .map(([field, value]) => ({ field, message: value.error })) };
  if (item.date != null) { record.date = item.date; record.date_precision = item.date_precision; }
  for (const [field, target] of Object.entries({ likes: 'likes_count', comments: 'comments_count', views: 'views_count',
    reshares: 'reposts_count', shares: 'shares_count', saves: 'saves_count' })) {
    if (item[field]?.value != null) {
      record[target] = item[field].value;
      if (['likes', 'comments'].includes(field) && record[`${field}_source`] === 'profile_grid') {
        delete record[`${field}_source`];
      }
    }
  }
  for (const field of ['grid_views_raw', 'grid_views_issue']) if (item[field] != null) record[field] = item[field];
  return record;
}

function mergeReels(previous, items, discovery, username, observedAt) {
  const records = new Map((previous?.records || []).filter(record => record?.url).map(record => [record.url, record]));
  for (const item of items || []) {
    if (!item?.url) continue;
    const old = records.get(item.url);
    if (old?.last_fetched_at && item.fetched_at && !isNewer(item.fetched_at, old.last_fetched_at)) {
      if (item.grid_views_raw != null && old.grid_views_raw == null) old.grid_views_raw = item.grid_views_raw;
      continue;
    }
    records.set(item.url, reelRecordFromItem(old, item, username));
  }
  for (const item of [...(discovery?.reel?.historical_items || []), ...(discovery?.reel?.items || [])]) {
    if (!item?.url) continue;
    const old = records.get(item.url);
    const gridCounts = {};
    for (const field of ['likes', 'comments']) {
      const metric = item.grid_engagement?.[field];
      if (Number.isFinite(metric?.value) && (old?.[`${field}_count`] == null || old[`${field}_source`] === 'profile_grid')) {
        gridCounts[`${field}_count`] = metric.value;
        gridCounts[`${field}_source`] = metric.source;
      }
    }
    if (old) {
      if (item.grid_views_raw != null) old.grid_views_raw = item.grid_views_raw;
      if (item.grid_views_issue != null) old.grid_views_issue = item.grid_views_issue;
      Object.assign(old, gridCounts);
      if (item.grid_engagement) old.grid_engagement = { ...old.grid_engagement, ...item.grid_engagement };
      continue;
    }
    records.set(item.url, {
      url: item.url, shortcode: item.shortcode, kind: item.kind || 'reel', account: username,
      last_fetched_at: observedAt || null, fetch_status: 'Discovered', status: 'grid_only',
      grid_views_raw: item.grid_views_raw ?? null, grid_views_issue: item.grid_views_issue ?? null,
      ...gridCounts,
      ...(item.grid_engagement ? { grid_engagement: item.grid_engagement } : {}),
      discovery_observed_at: discovery.reel.attempted_at || null
    });
  }
  return { ...(previous || {}), records: [...records.values()] };
}

const importedAt = new Date().toISOString();
const usernames = await readProfileList(join(repo, 'profiles', 'batch.md'));
const batchPath = join(repo, 'profiles', 'batch.md');

async function clearSyncedBatch() {
  const batch = await readFile(batchPath, 'utf8');
  const usernamesSet = new Set(usernames.map(username => username.toLowerCase()));
  const remaining = batch.split(/\r?\n/).filter(line => {
    const match = line.trim().match(/^https:\/\/(?:www\.)?instagram\.com\/([a-z0-9_](?:[a-z0-9._]{0,28}[a-z0-9_])?)\/?$/i);
    return !match || !usernamesSet.has(match[1].toLowerCase());
  }).join('\n');
  await writeFile(batchPath, remaining.replace(/\s*$/, '') + '\n', 'utf8');
}

const catalog = await readJson(catalogPath, { version: 1, profiles: [] });
const index = await readJson(indexPath, { profile_keys: [] });
const catalogEntries = new Map((catalog.profiles || []).map(entry => [entry.normalized_username || entry.username, entry]));
const profileKeys = new Set(index.profile_keys || []);
let changedProfiles = 0, changedReels = 0, discoveredReels = 0, detailedReels = 0;
let sourceProfiles = 0;
const skippedProfiles = [];

for (const username of usernames) {
  const source = join(collectorDir, username);
  const profile = await readJson(join(source, 'profile.json'), null);
  if (!profile) { skippedProfiles.push(username); continue; }
  sourceProfiles++;
  const discovery = await readJson(join(source, 'discovery.json'), {});
  const items = await readJson(join(source, 'items.json'), []);
  const run = await readJson(join(source, 'run.json'), {});
  const profilePath = join(profilesDir, `profile-${username}.json`);
  const reelsPath = join(reelsDir, `profile-${username}.json`);
  const previousProfile = await readJson(profilePath, {});
  const previousReels = await readJson(reelsPath, { records: [] });
  const nextProfile = mirrorProfile(previousProfile, profile, discovery, run);
  const reelItems = Array.isArray(discovery?.reel?.items) ? discovery.reel.items : [];
  const nextReels = mergeReels(previousReels, items, discovery, username, profile.fetched_at);
  if (await writeIfChanged(profilePath, nextProfile)) changedProfiles++;
  if (await writeIfChanged(reelsPath, nextReels)) changedReels++;
  discoveredReels += reelItems.length;
  detailedReels += items.length;
  profileKeys.add(username);
  if (!catalogEntries.has(username)) catalogEntries.set(username, { username, normalized_username: username, first_seen_at: profile.fetched_at || null });
}

if (!sourceProfiles) {
  console.log(JSON.stringify({ source_profiles: 0, skipped_profiles: skippedProfiles }, null, 2));
} else {
  const nextCatalog = { ...catalog, profiles: [...catalogEntries.values()] };
  const nextIndex = { ...index, profile_keys: [...profileKeys] };
  const catalogChanged = await writeIfChanged(catalogPath, nextCatalog);
  const indexChanged = await writeIfChanged(indexPath, nextIndex);
  const changed = changedProfiles > 0 || changedReels > 0 || catalogChanged || indexChanged;
  if (changed) {
    const meta = await readJson(metaPath, {});
    meta.updated_at = importedAt;
    meta.last_collector_sync = { synced_at: importedAt, source_profiles: sourceProfiles,
      changed_profile_mirrors: changedProfiles, changed_reel_mirrors: changedReels,
      discovered_reel_urls: discoveredReels, detailed_reel_records: detailedReels };
    await writeIfChanged(metaPath, meta);
  }

  await clearSyncedBatch();

  console.log(JSON.stringify({ source_profiles: sourceProfiles, skipped_profiles: skippedProfiles, changedProfiles, changedReels,
    discoveredReels, detailedReels, catalogChanged, indexChanged, syncedAt: changed ? importedAt : null }, null, 2));
}
