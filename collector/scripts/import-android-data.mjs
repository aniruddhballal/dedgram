import { readdir, readFile, mkdir, copyFile } from 'node:fs/promises';
import { resolve, join, relative, dirname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { paths, readJson, writeJson, writeSnapshot } from '../src/store.mjs';
import { writeReport } from '../src/report.mjs';
import { same, observationTime, validatePhoneProfile, planPhoneMerge } from '../src/android-data-import.mjs';

async function sourceFiles(directory, prefix = '') {
  const result = [];
  for (const entry of await readdir(join(directory, prefix), { withFileTypes: true })) {
    const name = join(prefix, entry.name);
    if (entry.isDirectory()) result.push(...await sourceFiles(directory, name));
    else if (entry.isFile()) result.push(name);
    else throw new Error(`Unexpected source entry: ${name}`);
  }
  return result.sort();
}
async function archiveSourceFiles(source, archive, files, hashes) {
  for (const file of files) {
    const destination = join(archive, 'phone', file);
    await mkdir(dirname(destination), { recursive: true });
    await copyFile(join(source, file), destination);
    const actual = createHash('sha256').update(await readFile(destination)).digest('hex');
    const normalized = file.replaceAll('\\', '/');
    if (actual !== hashes[normalized]) throw new Error(`Source changed during import: ${file}`);
  }
}
function mirrorProfile(previous, profile, summary) {
  const next = { ...previous, username: profile.username, url: profile.url,
    status: previous?.status || (profile.fetched_at ? 'Collected' : 'Pending') };
  if (profile.fetched_at && (!previous?.last_fetched_at || Date.parse(profile.fetched_at) >= Date.parse(previous.last_fetched_at))) {
    const names = { bio: 'bio', display_name: 'display_name', account_based_in: 'country', date_joined: 'date_joined',
      followers_count: 'followers_count', following_count: 'following_count', category: 'category',
      former_usernames_count: 'former_usernames_count', profile_picture_url: 'profile_picture_url' };
    for (const [source, target] of Object.entries(names)) if (profile[source] != null) next[target] = profile[source];
    if (profile.posts_count) next.posts_count = profile.posts_count.raw ?? profile.posts_count.value;
    next.last_fetched_at = profile.fetched_at;
    next.profile_text = profile.raw?.header_text || previous?.profile_text || '';
    next.about_text = profile.raw?.about_text || previous?.about_text || '';
    if (!['Deleted or username changed', 'Excluded'].includes(next.status)) next.status = 'Collected';
  }
  if (profile.android_capture) next.android_capture = profile.android_capture;
  if (summary.saved_reels || profile.android_capture?.complete_analysis) next.android_summary = summary;
  if (profile.excluded_from_collection) next.ignored = true;
  return next;
}
function mirrorReels(previous, plan, phone) {
  const records = new Map((previous?.records || []).map(record => [record.url, record]));
  const active = new Map(plan.items.map(item => [item.url, item]));
  for (const entry of phone.entries) {
    if (!entry.capture) continue;
    const item = active.get(entry.url), old = records.get(entry.url);
    if (old?.last_fetched_at && Date.parse(old.last_fetched_at) > Date.parse(item.fetched_at)) continue;
    const record = { ...old, url: item.url, shortcode: item.shortcode, kind: 'reel',
      account: item.observed_owner_username || phone.username, caption: item.caption,
      last_fetched_at: item.fetched_at, fetch_status: item.android_capture_complete === false ? 'Incomplete' : 'Collected',
      status: item.status, android_capture_complete: item.android_capture_complete,
      publication_observation: item.publication_observation || null, raw: item.raw,
      fetch_errors: Object.entries(item.raw?.android_capture || {}).filter(([, v]) => v?.error)
        .map(([field, v]) => ({ field, message: v.error })) };
    if (item.date != null) { record.date = item.date; record.date_precision = item.date_precision; }
    for (const [field, target] of Object.entries({ likes: 'likes_count', comments: 'comments_count', views: 'views_count',
      reshares: 'reposts_count', shares: 'shares_count', saves: 'saves_count' }))
      if (item[field]?.value != null) record[target] = item[field].value;
    records.set(item.url, record);
  }
  return { ...previous, records: [...records.values()] };
}

export async function importAndroidData({ repo, source, apply = false }) {
  repo = resolve(repo); source = resolve(source);
  const importedAt = new Date().toISOString(), collector = join(repo, 'collector');
  const allFiles = await sourceFiles(source), hashes = {};
  for (const file of allFiles) hashes[file.replaceAll('\\', '/')] = createHash('sha256').update(await readFile(join(source, file))).digest('hex');
  const phone = [], globalCodes = new Set();
  for (const file of allFiles.filter(name => /^profiles\/profile-[a-z0-9._]+\.json$/.test(name.replaceAll('\\', '/')))) {
    const username = file.split(/[\\/]/).at(-1).slice(8, -5);
    const record = validatePhoneProfile(username, await readJson(join(source, file)),
      await readJson(join(source, 'reels', `reels-${username}.json`)));
    for (const entry of record.entries) {
      if (globalCodes.has(entry.url)) throw new Error(`Reel appears under multiple profiles: ${entry.url}`);
      globalCodes.add(entry.url);
    }
    phone.push(record);
  }
  for (const file of allFiles.filter(name => /^reels\/reels-[a-z0-9._]+\.json$/.test(name.replaceAll('\\', '/')))) {
    const username = file.split(/[\\/]/).at(-1).slice(6, -5);
    if (phone.some(record => record.username === username)) continue;
    if (!await readJson(paths(collector, username).profile)) {
      throw new Error(`Collect profile details for @${username} before importing a reel-only export.`);
    }
    const record = validatePhoneProfile(username, { profile: { username, normalized_username: username } },
      await readJson(join(source, file)));
    record.reelsOnly = true;
    for (const entry of record.entries) {
      if (globalCodes.has(entry.url)) throw new Error(`Reel appears under multiple profiles: ${entry.url}`);
      globalCodes.add(entry.url);
    }
    phone.push(record);
  }
  if (!phone.length) throw new Error('No phone exports found; expected profiles/profile-*.json or reels/reels-*.json');
  const catalogPath = join(repo, 'data/dedgram-catalog.json'), indexPath = join(repo, 'data/database/profiles/index.json');
  const catalog = await readJson(catalogPath), index = await readJson(indexPath);
  if (!Array.isArray(catalog?.profiles) || !Array.isArray(index?.profile_keys)) throw new Error('Invalid repository catalog/index');
  const known = new Set([...index.profile_keys, ...catalog.profiles.map(p => p.normalized_username || p.username)]);
  const newNames = phone.map(p => p.username).filter(name => !known.has(name)).sort();
  const catalogEntries = new Map(catalog.profiles.map(p => [p.normalized_username || p.username, p]));
  const keys = new Set(index.profile_keys), plans = [];
  for (const entry of phone) {
    const path = paths(collector, entry.username);
    const before = { profile: await readJson(path.profile), discovery: await readJson(path.discovery, {}),
      items: await readJson(path.items, []), run: await readJson(path.run, {}) };
    const plan = planPhoneMerge(entry, before, importedAt);
    keys.add(entry.username);
    const oldCatalog = catalogEntries.get(entry.username);
    const nextCatalog = oldCatalog ? structuredClone(oldCatalog) : { username: entry.username, normalized_username: entry.username,
      first_seen_at: observationTime(entry.profile.first_seen_at) || null };
    if (entry.profile.excluded_from_collection) nextCatalog.excluded_from_collection = true;
    if (plan.profile.android_capture) nextCatalog.android_capture = plan.profile.android_capture;
    catalogEntries.set(entry.username, nextCatalog);
    const profileMirrorPath = join(repo, 'data/database/profiles', `profile-${entry.username}.json`);
    const reelMirrorPath = join(repo, 'data/database/content/reels', `profile-${entry.username}.json`);
    const oldMirror = await readJson(profileMirrorPath), oldReels = await readJson(reelMirrorPath);
    const profileMirror = mirrorProfile(oldMirror, plan.profile, plan.summary);
    const reelMirror = mirrorReels(oldReels, plan, entry);
    plans.push({ ...plan, before, path, profileMirrorPath, reelMirrorPath, profileMirror, reelMirror,
      profileMirrorChanged: !same(oldMirror, profileMirror), reelMirrorChanged: entry.entries.some(e => e.capture) && !same(oldReels, reelMirror) });
  }
  const nextCatalog = { ...catalog, profiles: [...catalogEntries.values()] }, nextIndex = { ...index, profile_keys: [...keys] };
  const summary = { mode: apply ? 'apply' : 'dry-run', source_profiles: phone.length, source_reels: phone.reduce((n, p) => n + p.entries.filter(e => e.capture).length, 0),
    known_profiles_before: known.size, known_profiles_after: new Set([...keys, ...catalogEntries.keys()]).size, new_profiles: newNames,
    native_profile_captures: phone.filter(p => p.profile.capture_status === 'complete').length,
    new_reel_captures: plans.reduce((n, p) => n + p.newCaptures, 0), refreshed_reel_records: plans.reduce((n, p) => n + p.updatedCaptures, 0),
    changed_collector_profiles: plans.filter(p => p.changed).map(p => p.username),
    changed_profile_mirrors: plans.filter(p => p.profileMirrorChanged).length,
    changed_reel_mirrors: plans.filter(p => p.reelMirrorChanged).length,
    phone_full_data: plans.reduce((n, p) => n + p.summary.full_data, 0), phone_partial: plans.reduce((n, p) => n + p.summary.partial, 0),
    verified_phone_scans: plans.filter(p => p.summary.scan_complete).map(p => p.username),
    catalog_changed: !same(catalog, nextCatalog), index_changed: !same(index, nextIndex) };
  if (!apply || !(plans.some(p => p.changed || p.profileMirrorChanged || p.reelMirrorChanged) || summary.catalog_changed || summary.index_changed)) return summary;
  // All identities, checkpoints, payloads and derived documents are validated before any writes.
  const archive = join(collector, 'data/imports/android', importedAt.replace(/[:.]/g, '-') + '-split');
  await mkdir(archive, { recursive: true });
  const changedNames = new Set(plans.filter(p => p.changed || p.profileMirrorChanged || p.reelMirrorChanged).map(p => p.username));
  const archivedFiles = allFiles.filter(file => {
    const normalized = file.replaceAll('\\', '/');
    const profile = normalized.match(/^(?:profiles|reels)\/(?:profile|reels)-([a-z0-9._]+)\.json$/);
    return !profile || changedNames.has(profile[1]);
  });
  await archiveSourceFiles(source, archive, archivedFiles, hashes);
  for (const plan of plans) {
    if (plan.changed) {
      await writeSnapshot(plan.path, { username: plan.username, phase: 'before-android-data-import', snapshotAt: importedAt, ...plan.before });
      await writeJson(plan.path.profile, plan.profile); await writeJson(plan.path.discovery, plan.discovery);
      await writeJson(plan.path.items, plan.items); await writeJson(plan.path.run, plan.run);
      await writeReport(plan.path, plan.profile, plan.discovery, plan.items, plan.run);
      await writeSnapshot(plan.path, { username: plan.username, phase: 'after-android-data-import', snapshotAt: importedAt,
        profile: plan.profile, discovery: plan.discovery, items: plan.items, run: plan.run });
    }
    if (plan.profileMirrorChanged) await writeJson(plan.profileMirrorPath, plan.profileMirror);
    if (plan.reelMirrorChanged) await writeJson(plan.reelMirrorPath, plan.reelMirror);
  }
  if (summary.catalog_changed) await writeJson(catalogPath, nextCatalog);
  if (summary.index_changed) await writeJson(indexPath, nextIndex);
  const manifestPath = join(archive, 'manifest.json');
  const receipt = { imported_at: importedAt, manifest: relative(repo, manifestPath).replaceAll('\\', '/'),
    phone_profiles: summary.source_profiles, phone_captures: summary.source_reels, full_data: summary.phone_full_data,
    partial: summary.phone_partial, new_profiles: newNames, new_reel_captures: summary.new_reel_captures };
  const metaPath = join(repo, 'data/database/meta.json');
  await writeJson(metaPath, { ...await readJson(metaPath, {}), updated_at: importedAt, last_phone_import: receipt });
  await writeJson(manifestPath, { schema_version: 1, imported_at: importedAt, source_layout: 'android-split-v4',
    archive_mode: 'changed-profile-delta', archived_source_files: archivedFiles.map(file => file.replaceAll('\\', '/')), sha256: hashes, summary,
    profiles: plans.map(p => ({ username: p.username, ...p.summary,
      changed: p.changed, new_captures: p.newCaptures, refreshed_records: p.updatedCaptures })) });
  return { ...summary, manifest: receipt.manifest };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const source = process.argv.find(arg => arg.startsWith('--source='))?.slice(9);
  if (!source) throw new Error('Usage: node scripts/import-android-data.mjs --source=Documents/dedgram [--apply]');
  const repo = process.argv.find(arg => arg.startsWith('--repo='))?.slice(7) || resolve(import.meta.dirname, '../..');
  console.log(JSON.stringify(await importAndroidData({ repo, source, apply: process.argv.includes('--apply') }), null, 2));
}
