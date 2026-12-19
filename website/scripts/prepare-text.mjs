import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { digest, json, save } from '../lib/incremental.mjs';
import { rankTextMatches } from '../lib/text-matches.mjs';
import { savedReelRows } from '../lib/saved-observations.mjs';

export async function prepareText(site) {
  const source = join(site, 'snapshot');
  const { profile_keys } = await json(join(source, 'index.json'));
  const bios = [], captions = new Map();
  for (const username of profile_keys) {
    const [profile, discovery, items] = await Promise.all(['profile.json', 'discovery.json', 'items.json'].map(file => json(join(source, username, file))));
    if (typeof profile.bio === 'string' && profile.bio.trim()) bios.push(profile.bio);
    const rows = [...new Map(savedReelRows(discovery, items, { includeHistory: true }).map(row => [row.url || row.shortcode, row])).values()];
    for (const row of rows) {
      if ((row.shortcode || row.url) && typeof row.caption === 'string' && row.caption.trim()) captions.set(row.shortcode || row.url, row.caption);
    }
  }
  const file = join(site, '.cache', 'text-analysis.json');
  const previous = await json(file);
  const implementation = await readFile(new URL('../lib/text-matches.mjs', import.meta.url), 'utf8');
  const result = {};
  for (const [name, texts] of Object.entries({ bios, captions: [...captions.values()] })) {
    const input = digest(JSON.stringify(texts) + implementation);
    const version = digest(implementation);
    console.log(`Text analysis ${name}: ${texts.length} records${previous[name]?.input === input ? ' (unchanged)' : ' (updating comparisons)'}`);
    const cache = previous[name]?.version === version ? previous[name].cache || {} : {};
    result[name] = previous[name]?.input === input ? previous[name] : { input, version, rows: rankTextMatches(texts, { cache }), cache };
  }
  await save(file, result);
  return result;
}
