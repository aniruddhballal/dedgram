import { readFile, readdir, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';

// Export only discovered reel identities. The phone merges this document by
// shortcode and keeps its own capture status, timestamps and measurements.
const args = process.argv.slice(2);
const output = args.find(value => value.startsWith('--output='))?.slice(9);
const names = args.filter(value => !value.startsWith('--'));
if (!output) throw new Error('Usage: node export-android-queue.mjs --output=FILE [username ...]');
const root = resolve(import.meta.dirname, '../data');
const directories = names.length ? names : await readdir(root, { withFileTypes: true }).then(items => items.filter(item => item.isDirectory()).map(item => item.name));
const reels = [];
const seen = new Set();
for (const username of directories) {
  if (!/^[a-z0-9][a-z0-9._]{0,29}$/i.test(username)) throw new Error(`Invalid profile name: ${username}`);
  let profile;
  let items;
  try {
    [profile, items] = await Promise.all([
      readFile(join(root, username, 'profile.json'), 'utf8').then(JSON.parse),
      readFile(join(root, username, 'items.json'), 'utf8').then(JSON.parse),
    ]);
  } catch (error) {
    if (names.length) throw error;
    continue;
  }
  if (profile.excluded_from_collection || profile.account_status === 'deleted') continue;
  if (!Array.isArray(items)) throw new Error(`Invalid items.json for ${username}`);
  for (const item of items) {
    const match = /^https:\/\/(?:www\.)?instagram\.com\/(?:reel|reels|p)\/([A-Za-z0-9_-]+)\/?(?:\?.*)?$/.exec(item.url ?? '');
    if (!match || !item.shortcode || match[1] !== item.shortcode) continue;
    if (seen.has(item.shortcode)) continue;
    seen.add(item.shortcode);
    reels.push({ url: `https://www.instagram.com/reel/${item.shortcode}/`, username, status: null });
  }
}
await writeFile(resolve(output), `${JSON.stringify({ version: 1, source: 'collector_saved_reel_urls', reels }, null, 2)}\n`);
console.log(`Exported ${reels.length} unique reel URLs from ${directories.length} profile folders to ${resolve(output)}`);
