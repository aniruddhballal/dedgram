import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

// Reuse requires identical image bytes; no visual tolerance or pixel matching.
export async function findReusedCovers(mediaDir, reels, { aliases = {}, digests = {}, onProgress = () => {} } = {}) {
  const ownerByShortcode = new Map();
  for (const { shortcode, username } of reels) {
    if (shortcode && username && !ownerByShortcode.has(shortcode)) ownerByShortcode.set(shortcode, username);
  }
  const present = (await readdir(mediaDir, { withFileTypes: true })).filter(entry => entry.isFile()).map(entry => entry.name);
  const files = [...new Set([...present, ...Object.keys(aliases)])]
    .filter(file => file.endsWith('.jpg') && ownerByShortcode.has(file.slice(0, -4))).sort();
  const groups = new Map();
  let processed = 0;
  for (const file of files) {
    if (++processed % 250 === 0 || processed === files.length) onProgress({ processed, total: files.length, file });
    const physical = aliases[file] || file;
    const digest = digests[physical] || createHash('sha256').update(await readFile(join(mediaDir, physical))).digest('hex');
    let group = groups.get(digest);
    if (!group) {
      group = { file, reels: 0, profiles: new Set() };
      groups.set(digest, group);
    }
    group.reels++;
    group.profiles.add(ownerByShortcode.get(file.slice(0, -4)));
  }
  return {
    scanned: files.length,
    groups: [...groups.values()].filter(group => group.reels > 1)
      .map(({ file, reels, profiles }) => ({ file, reels, profiles: profiles.size, usernames: [...profiles].sort() }))
      .sort((a, b) => b.reels - a.reels || b.profiles - a.profiles || a.file.localeCompare(b.file))
  };
}
