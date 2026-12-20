import { coverSignature } from '../lib/cover-state.mjs';
import { digest, json, save } from '../lib/incremental.mjs';
import { copyFile, readdir, readFile, writeFile, rename, unlink } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findReusedCovers } from '../lib/reused-covers.mjs';
import { savedReelRows } from '../lib/saved-observations.mjs';

export async function deduplicateCovers(snapshot) {
  const media = join(snapshot, 'media');
  const cacheFile = join(snapshot, '..', '.cache', `covers-${digest(resolve(snapshot)).slice(0, 12)}.json`);
  const cache = await json(cacheFile);
  const memo = cache.memo || {};
  const version = digest(await readFile(new URL('../lib/reused-covers.mjs', import.meta.url), 'utf8'));
  const signature = () => coverSignature(snapshot, memo);
  const input = await signature();
  const prepared = await json(join(snapshot, 'cover-analysis.json'), null);
  if (cache.version === version && cache.input === input && prepared && cache.analysis === digest(JSON.stringify(prepared))) {
    console.log('Cover analysis unchanged; no hashing, similarity analysis or deletion needed.');
    return { aliases: prepared.aliases, reusedCovers: prepared.reusedCovers, removed: 0 };
  }
  const readJson = async (file, fallback) => {
    try { return JSON.parse(await readFile(join(snapshot, file), 'utf8')); }
    catch (error) { if (error.code === 'ENOENT' && fallback !== undefined) return fallback; throw error; }
  };
  const saveJson = async (file, data) => {
    await writeFile(join(snapshot, `${file}.tmp`), JSON.stringify(data) + '\n');
    await rename(join(snapshot, `${file}.tmp`), join(snapshot, file));
  };
  const previous = await readJson('media-aliases.json', {});
  const fingerprints = cache.version && cache.version !== version ? {} : await readJson('cover-fingerprints.json', {});
  // Profile photos are always kept as their own physical files. Restore any
  // avatar files removed by older runs before dropping their old aliases.
  for (const [avatar, target] of Object.entries(previous)) {
    if (!/^avatar-[a-z0-9._]+\.jpg$/i.test(avatar)) continue;
    try { await readFile(join(media, avatar)); }
    catch (error) {
      if (error.code !== 'ENOENT') throw error;
      await copyFile(join(media, target), join(media, avatar));
    }
  }
  const files = (await readdir(media))
    .filter(file => /\.jpg$/i.test(file) && !/^avatar-[a-z0-9._]+\.jpg$/i.test(file))
    .sort();
  const canonical = new Map();
  const targets = new Map();
  const duplicates = [];
  let savedBytes = 0;
  console.log(`Checking ${files.length} JPEG files; unchanged images use cached digests.`);
  let hashed = 0;
  for (const file of files) {
    const digest = memo[join(media, file)].hash;
    if (++hashed % 500 === 0 || hashed === files.length) console.log(`Checking ${hashed}/${files.length}: ${file}`);
    const target = canonical.get(digest) || file;
    canonical.set(digest, target);
    targets.set(file, target);
    if (target !== file) { duplicates.push(file); savedBytes += Number(memo[join(media, file)].stamp.split(':')[0]); }
  }
  const aliases = {};
  // Physical files take precedence when sync has refreshed a previously aliased image.
  for (const file of new Set([...Object.keys(previous), ...files])) {
    if (/^avatar-[a-z0-9._]+\.jpg$/i.test(file)) continue;
    const target = targets.get(file) || targets.get(previous[file]);
    if (!target) throw new Error(`Missing retained image for ${file}; restore it before deduplicating.`);
    if (target !== file) aliases[file] = target;
  }
  const decisions = cache.version === version ? cache.decisions || {} : {};
  const { profile_keys } = await readJson('index.json');
  const reels = await readJson('reel-covers.json', []);
  for (const username of profile_keys) {
    const discovery = await readJson(`${username}/discovery.json`, {});
    const items = await readJson(`${username}/items.json`, []);
    reels.push(...savedReelRows(discovery, items, { includeHistory: true }).map(item => ({ username, ...item })));
  }
  console.log(`Analysing ${files.length} image files; ${duplicates.length} exact duplicates. ${Object.keys(fingerprints).length} cached fingerprints available.`);
  const reusedCovers = await findReusedCovers(media, reels, { aliases, fingerprints, decisions, digests: Object.fromEntries(files.map(file => [file, memo[join(media, file)].hash])), onProgress: ({ processed, total, file }) => console.log(`Exact cover grouping ${processed}/${total}: ${file}`) });
  // Persist references before removing duplicates, so interruption cannot lose reel mappings.
  await saveJson('media-aliases.json', aliases);
  await saveJson('cover-fingerprints.json', fingerprints);
  await saveJson('cover-analysis.json', { schema_version: 1, aliases, reusedCovers });
  console.log(`Saving complete; removing ${duplicates.length} exact duplicate files.`);
  for (const [index, file] of duplicates.entries()) {
    await unlink(join(media, file));
    if ((index + 1) % 1000 === 0) console.log(`Removed ${index + 1}/${duplicates.length} duplicates.`);
  }
  const finalInput = await signature();
  const analysis = { schema_version: 1, aliases, reusedCovers, input_signature: finalInput };
  await saveJson('cover-analysis.json', analysis);
  await save(cacheFile, { input: finalInput, version, memo, decisions, analysis: digest(JSON.stringify(analysis)) });
  console.log(`Removed ${duplicates.length} exact duplicates (${(savedBytes / 1024 / 1024).toFixed(1)} MB). Preserved ${reusedCovers.scanned} reel covers and their reuse counts.`);
  return { aliases, reusedCovers, removed: duplicates.length };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await deduplicateCovers(resolve(dirname(fileURLToPath(import.meta.url)), '../snapshot'));
}
