import { readdir, readFile, mkdir, writeFile, access } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = resolve(process.argv[2] || fileURLToPath(new URL('../..', import.meta.url)));
const profilesDir = join(repo, 'data', 'database', 'profiles');
const collectorDir = join(repo, 'collector', 'data');
const excludedStatuses = new Set(['Deleted or username changed', 'Excluded', 'Age restricted', 'False identification']);
const excludedAccountStatuses = new Set(['deleted', 'deleted_or_username_changed', 'age_restricted', 'false_identification']);

const readJson = async (file) => JSON.parse(await readFile(file, 'utf8'));
const excluded = (profile) => Boolean(profile.excluded_from_collection || profile.excluded_from_analysis ||
  profile.exclusion || profile.false_identification || excludedStatuses.has(profile.status) ||
  excludedAccountStatuses.has(profile.account_status));

const profileFiles = (await readdir(profilesDir)).filter(file => /^profile-.*\.json$/.test(file));
const profiles = await Promise.all(profileFiles.map(file => readJson(join(profilesDir, file))));
const active = profiles.filter(profile => !excluded(profile));
const results = [];

for (let i = 0; i < active.length; i += 6) {
  const batch = active.slice(i, i + 6);
  const batchResults = await Promise.all(batch.map(async (profile) => {
    const destinationDir = join(collectorDir, profile.username);
    const destination = join(destinationDir, 'profile.jpg');
    try {
      await access(destination);
      return { username: profile.username, status: 'already_present' };
    } catch (error) {
      if (error.code !== 'ENOENT') return { username: profile.username, status: 'error', error: error.message };
    }
    const url = profile.profile_picture_url;
    if (!url) return { username: profile.username, status: 'no_saved_url' };
    try {
      const response = await fetch(url, {
        headers: { 'user-agent': 'Mozilla/5.0', accept: 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8' },
        signal: AbortSignal.timeout(15000)
      });
      const contentType = response.headers.get('content-type') || '';
      if (!response.ok || !contentType.startsWith('image/')) {
        return { username: profile.username, status: 'download_failed', error: `HTTP ${response.status}; ${contentType || 'no content type'}` };
      }
      await mkdir(destinationDir, { recursive: true });
      await writeFile(destination, Buffer.from(await response.arrayBuffer()));
      return { username: profile.username, status: 'downloaded' };
    } catch (error) {
      return { username: profile.username, status: 'download_failed', error: error.message };
    }
  }));
  results.push(...batchResults);
  console.log(`Processed ${Math.min(i + batch.length, active.length)}/${active.length}`);
}

const counts = Object.fromEntries([...new Set(results.map(result => result.status))].map(status =>
  [status, results.filter(result => result.status === status).length]));
console.log(JSON.stringify({ total_non_excluded: active.length, counts,
  no_saved_url: results.filter(result => result.status === 'no_saved_url').map(result => result.username),
  download_failed: results.filter(result => result.status === 'download_failed') }, null, 2));
