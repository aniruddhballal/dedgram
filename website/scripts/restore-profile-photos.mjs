import { execFileSync } from 'node:child_process';
import { readFile, readdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { json, save, writeChanged } from '../lib/incremental.mjs';
import { downloadProfilePicture, profileImageInfo, writeOriginalProfilePicture, readOriginalProfilePicture } from '../../collector/src/profile-picture.mjs';

const site = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repo = resolve(site, '..');
const media = join(site, 'snapshot', 'media');
const names = (await readdir(media)).filter(name => /^avatar-[a-z0-9._]+\.jpg$/i.test(name)).sort();
const wanted = new Set(names.map(name => `website/snapshot/media/${name}`));
const git = (args, input) => execFileSync('git', ['-c', 'core.safecrlf=false', ...args], { cwd: repo, input, maxBuffer: 128 * 1024 * 1024, stdio: ['pipe', 'pipe', 'pipe'] });
const revisions = [];
let commit;
for (const line of git(['log', '--format=@@%H', '--name-only', '--', 'website/snapshot/media/avatar-*.jpg']).toString().split(/\r?\n/)) {
  if (line.startsWith('@@')) commit = line.slice(2);
  else if (wanted.has(line)) revisions.push({ file: line, commit });
}
const blobs = git(['cat-file', '--batch'], revisions.map(row => `${row.commit}:${row.file}`).join('\n') + '\n');
const originals = new Map();
let offset = 0;
for (const revision of revisions) {
  const end = blobs.indexOf(10, offset);
  const header = blobs.subarray(offset, end).toString();
  offset = end + 1;
  if (header.endsWith(' missing')) continue;
  const size = Number(header.split(' ').at(-1));
  const bytes = blobs.subarray(offset, offset + size);
  offset += size + 1;
  if (originals.has(revision.file)) continue;
  try {
    const info = profileImageInfo(bytes);
    // Historical DOM captures were 151px (or 252px mobile PNG captures).
    // The known original CDN snapshots use these square download sizes.
    if (info.width === info.height && [150,224,320,640,1080].includes(info.width)) {
      originals.set(revision.file, { bytes, provenance: { acquired_via: 'git_original_recovery', recovered_from: revision.commit } });
    }
  } catch {}
}
console.log(`Audited ${names.length} saved avatars; ${originals.size} historical square download candidates.`);
const report = [];
for (let start = 0; start < names.length; start += 4) {
  await Promise.all(names.slice(start, start + 4).map(async name => {
    const username = name.slice('avatar-'.length, -4);
    const collectorBase = join(repo, 'collector', 'data', username);
    const existing = await readOriginalProfilePicture(join(collectorBase, 'profile.jpg'));
    let original = existing ? { bytes: existing.bytes, provenance: existing.metadata } : originals.get(`website/snapshot/media/${name}`);
    const failures = [];
    if (!original && !process.argv.includes('--offline')) {
      const records = await Promise.all([
        json(join(collectorBase, 'profile.json')), json(join(site, 'snapshot', username, 'profile.json')),
        json(join(repo, 'data', 'database', 'profiles', `profile-${username}.json`))
      ]);
      for (const url of new Set(records.map(row => row.profile_picture_url).filter(Boolean))) {
        try {
          original = { bytes: await downloadProfilePicture(url), provenance: { acquired_via: 'original_cdn_download', source_url: url } };
          break;
        } catch (error) { failures.push(error.message); }
      }
      if (!original) {
        try {
          const url = `https://dedgram.vercel.app/media/${name}`;
          const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
          if (!response.ok) throw new Error(`Previous deployment returned HTTP ${response.status}.`);
          const bytes = Buffer.from(await response.arrayBuffer());
          const info = profileImageInfo(bytes);
          if (info.width !== info.height || ![150,224,320,640,1080].includes(info.width)) throw new Error('Previous deployment also has a rendered avatar capture.');
          original = { bytes, provenance: { acquired_via: 'previous_deployment_original_recovery', source_url: url } };
        } catch (error) { failures.push(error.message); }
      }
    }
    if (!original) {
      report.push({ username, status: 'unresolved', errors: failures });
      console.warn(`Unresolved @${username}: ${failures.join('; ') || 'No historical original'}`);
      return;
    }
    if (!existing) await writeOriginalProfilePicture(join(collectorBase, 'profile.jpg'), original.bytes, original.provenance);
    const changed = await writeChanged(join(media, name), original.bytes);
    report.push({ username, status: changed ? 'restored' : 'verified', ...profileImageInfo(original.bytes), ...original.provenance });
  }));
  console.log(`Checked ${Math.min(start + 4, names.length)}/${names.length} avatars.`);
}
await save(join(site, '.cache', 'avatar-restoration.json'), { checked_at: new Date().toISOString(), profiles: report.sort((a,b) => a.username.localeCompare(b.username)) });
console.log(JSON.stringify({ total: names.length, restored: report.filter(row => row.status === 'restored').length,
  already_original: report.filter(row => row.status === 'verified').length, unresolved: report.filter(row => row.status === 'unresolved').map(row => row.username) }));
if (report.some(row => row.status === 'unresolved')) process.exitCode = 1;
