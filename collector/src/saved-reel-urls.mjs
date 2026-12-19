import { readFile, readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';

function reelUrl(record, allowShortcode) {
  try {
    const url = new URL(record.url);
    if (['instagram.com', 'www.instagram.com', 'm.instagram.com'].includes(url.hostname.toLowerCase())) {
      const match = url.pathname.match(/^\/(?:[A-Za-z0-9._]+\/)?reels?\/([\w-]+)\/?$/i);
      if (match) return `https://www.instagram.com/reel/${match[1]}/`;
    }
  } catch {}
  if (allowShortcode && /^[\w-]+$/.test(record.shortcode || '')) return `https://www.instagram.com/reel/${record.shortcode}/`;
  return null;
}

export async function savedReelUrls(collectorRoot, username, { limit = 2 } = {}) {
  if (!/^[A-Za-z0-9._]{1,30}$/.test(username) || ['.', '..'].includes(username)) throw new Error('Invalid profile username.');
  const found = new Map();
  const warnings = [];
  const read = async (path, fallback) => {
    try { return JSON.parse(await readFile(path, 'utf8')); }
    catch (error) {
      if (error.code !== 'ENOENT') warnings.push(`${path}: ${error.message}`);
      return fallback;
    }
  };
  const add = (rows, source, grid = false) => {
    if (!Array.isArray(rows)) { warnings.push(`${source}: expected an array.`); return; }
    for (const record of rows) {
      if (!record || typeof record !== 'object') continue;
      const url = reelUrl(record, grid || record.kind === 'reel');
      if (url && !found.has(url)) found.set(url, source);
    }
  };
  const inspect = async (directory, label) => {
    const [items, discovery, covers] = await Promise.all([
      read(join(directory, 'items.json'), []), read(join(directory, 'discovery.json'), {}), read(join(directory, 'covers.json'), [])
    ]);
    add(items, `${label}/items.json`);
    add(discovery?.reel?.items || [], `${label}/discovery.json:reel.items`, true);
    add(discovery?.reel?.historical_items || [], `${label}/discovery.json:reel.historical_items`, true);
    add(covers, `${label}/covers.json`, true);
  };
  const base = join(collectorRoot, 'data', username);
  await inspect(base, `collector/data/${username}`);
  if (found.size < limit) await inspect(resolve(collectorRoot, '../website/snapshot', username), `website/snapshot/${username}`);
  if (found.size < limit) {
    let entries = [];
    try { entries = await readdir(join(base, 'history'), { withFileTypes: true }); }
    catch (error) { if (error.code !== 'ENOENT') warnings.push(`Collector history: ${error.message}`); }
    for (const entry of entries.filter(entry => entry.isDirectory()).sort((a, b) => b.name.localeCompare(a.name))) {
      await inspect(join(base, 'history', entry.name), `collector/data/${username}/history/${entry.name}`);
      if (found.size >= limit) break;
    }
  }
  const records = [...found].slice(0, limit).map(([url, source]) => ({ url, source }));
  return { records, warnings };
}
