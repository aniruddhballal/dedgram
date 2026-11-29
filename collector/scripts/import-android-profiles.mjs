import { readFile, readdir, mkdir, copyFile } from 'node:fs/promises';
import { resolve, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { paths, readJson, writeJson, writeSnapshot, mergeProfile } from '../src/store.mjs';
import { writeReport } from '../src/report.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sourceArg = process.argv.find(arg => arg.startsWith('--source='));
if (!sourceArg) throw new Error('Use --source=Documents/dedgram; add --apply to save');
const source = resolve(sourceArg.slice('--source='.length));
const files = await readdir(source);
const perProfile = files.filter(name => /^profile-[a-z0-9._]+\.json$/.test(name));
const phone = [];
if (perProfile.length) {
  for (const name of perProfile) {
    const document = JSON.parse(await readFile(join(source, name), 'utf8'));
    const identity = document.profile?.normalized_username;
    if (name !== `profile-${identity}.json`) throw new Error(`Profile identity mismatch: ${name}`);
    phone.push(document.profile);
  }
} else {
  const legacy = JSON.parse(await readFile(join(source, 'profiles.json'), 'utf8'));
  if (!Array.isArray(legacy.profiles)) throw new Error('Invalid profiles.json');
  phone.push(...legacy.profiles);
}

const normalize = value => String(value ?? '').replace(/^@/, '').trim().toLowerCase();
const valid = value => /^[a-z0-9._]{1,30}$/.test(value);
const asDate = value => {
  if (value == null || value === '') return null;
  const millis = /^\d+$/.test(String(value)) ? Number(value) : Date.parse(value);
  return Number.isFinite(millis) && millis > 0 ? new Date(millis).toISOString() : null;
};
const capturedAt = entry => asDate(entry.capture_finished_at) ?? asDate(entry.fetched_at);
const numeric = value => value && typeof value.value === 'number' && Number.isFinite(value.value) ? value : null;
const present = value => value !== null && value !== undefined && value !== '';
const updates = [], seen = new Set();
for (const entry of phone) {
  const username = normalize(entry.normalized_username || entry.username);
  if (!valid(username) || seen.has(username)) throw new Error(`Invalid or duplicate phone profile: ${username}`);
  seen.add(username);
  const path = paths(root, username);
  const previous = await readJson(path.profile);
  const observation = capturedAt(entry);
  const complete = entry.capture_status === 'complete' && observation != null;
  const newer = !previous?.fetched_at || observation && Date.parse(observation) >= Date.parse(previous.fetched_at);
  const next = previous ? structuredClone(previous) : {
    username, url: `https://www.instagram.com/${username}/`, fetched_at: null,
    current_username: username, username_history: [{username, role:'current username', first_seen_at:asDate(entry.first_seen_at) ?? observation}]
  };
  // Keep the full observation, including field availability and a cropped avatar.
  // An incomplete phone attempt is evidence, not a replacement for good desktop fields.
  if (observation && (!next.android_capture?.capture_finished_at ||
      Date.parse(observation) >= Date.parse(capturedAt(next.android_capture) || 0))) {
    next.android_capture = entry;
  }
  if (complete && newer) {
    const observed = {username, url:next.url, fetched_at:observation};
    for (const field of ['display_name','bio','category','date_joined','account_based_in','former_usernames_count'])
      if (present(entry[field])) observed[field] = entry[field];
    for (const field of ['posts_count','followers_count','following_count'])
      if (numeric(entry[field])) observed[field] = entry[field];
    if (numeric(entry.posts_count)) observed.posts_count_observed_at = observation;
    Object.assign(next, mergeProfile(previous, observed));
  }
  if (entry.reels_count != null && Number.isInteger(entry.reels_count) && entry.reels_count >= 0) {
    const countAt = asDate(entry.reels_count_observed_at) ?? observation;
    if (countAt && (!next.reels_count_observed_at || Date.parse(countAt) >= Date.parse(next.reels_count_observed_at))) {
      next.reels_count = entry.reels_count;
      next.reels_count_observed_at = countAt;
      next.reels_count_source = 'android';
    }
  }
  if (JSON.stringify(next) !== JSON.stringify(previous)) updates.push({username,path,previous,next,observation,complete,newer});
}

console.log(JSON.stringify({mode:process.argv.includes('--apply')?'apply':'dry-run',phone_profiles:phone.length,
  updates:updates.map(({username,complete,newer})=>({username,complete,newer}))}, null, 2));
if (process.argv.includes('--apply') && updates.length) {
  const importedAt = new Date().toISOString();
  const batch = join(root,'data','imports','android',importedAt.replace(/[:.]/g,'-')+'-profiles');
  await mkdir(batch,{recursive:true});
  for (const name of perProfile.length ? perProfile : ['profiles.json'])
    await copyFile(join(source,name),join(batch,name));
  for (const {username,path,previous,next} of updates) {
    const discovery = await readJson(path.discovery, {});
    const items = await readJson(path.items, []);
    const run = await readJson(path.run, {});
    await writeSnapshot(path,{username,phase:'before-android-profile-import',snapshotAt:importedAt,profile:previous,discovery,items,run});
    await writeJson(path.profile,next);
    await writeReport(path,next,discovery,items,run);
    await writeSnapshot(path,{username,phase:'after-android-profile-import',snapshotAt:importedAt,profile:next,discovery,items,run});
  }
  await writeJson(join(batch,'manifest.json'),{schema_version:1,imported_at:importedAt,
    profiles:updates.map(({username,observation,complete,newer})=>({username,observation,complete,newer}))});
  console.log(`Saved source archive: ${batch}`);
}
