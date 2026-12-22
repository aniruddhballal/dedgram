import { readFile, readdir, mkdir, unlink } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { digest, json, save, writeChanged } from './incremental.mjs';
import { coverSignature } from './cover-state.mjs';

const idPattern = /^[A-Za-z0-9_-]+$/;
export const isProfileImage = name => /^avatar-[a-z0-9._]+\.jpg$/i.test(name);
export async function collectionPlan(repo) {
  const file = join(repo, 'data/database/manual-cover-groups.json');
  let document;
  try { document = JSON.parse(await readFile(file, 'utf8')); }
  catch (error) { throw new Error(`Cannot read manual cover decisions at ${file}: ${error.message}`); }
  if (document.schema_version !== 1 || !Array.isArray(document.groups)) throw new Error('Invalid manual cover decisions; website covers were not changed.');
  const members = new Set(), collections = [];
  for (const group of document.groups) {
    if (!idPattern.test(group.representative || '') || !Array.isArray(group.members) || !group.members.includes(group.representative)) throw new Error('Invalid completed cover collection.');
    const ids = [...new Set(group.members)].sort();
    for (const id of ids) {
      if (!idPattern.test(id) || members.has(id)) throw new Error(`Invalid or multiply assigned reel in completed collections: ${id}`);
      members.add(id);
    }
    const relative = document.mappings?.[group.representative]?.cover_file;
    if (typeof relative !== 'string' || !/^collector\/data\/[a-z0-9._]+\/covers\/[A-Za-z0-9_-]+\.jpg$/i.test(relative)
      || relative.split('/').pop() !== `${group.representative}.jpg`) throw new Error(`Missing original collector image path for collection ${group.representative}.`);
    const bytes = await readFile(resolve(repo, relative));
    collections.push({ representative: group.representative, name: group.name || '', members: ids,
      file: `collection-${group.representative}.jpg`, image_digest: digest(bytes), bytes });
  }
  collections.sort((a, b) => a.representative.localeCompare(b.representative));
  const superalbums = (document.superalbums || []).map(parent => ({
    id: parent.id, name: parent.name,
    members: [...new Set([...document.groups, ...(document.drafts || []), ...(document.active ? [document.active] : [])]
      .filter(group => group.superalbum_id === parent.id).flatMap(group => group.members))].sort()
  }));
  const manifest = { schema_version: 1, mode: 'manual_collections', superalbums, collections: collections.map(({ bytes, ...record }) => record) };
  manifest.source_digest = digest(JSON.stringify(manifest));
  return { ...manifest, images: collections };
}

export async function publishCollections(site, repo = resolve(site, '..'), prepared) {
  const plan = prepared || await collectionPlan(repo);
  const snapshot = join(site, 'snapshot'), media = join(snapshot, 'media');
  await mkdir(media, { recursive: true });
  const aliases = {}, keep = new Set(plan.collections.map(group => group.file));
  for (const group of plan.collections) for (const id of group.members) aliases[`${id}.jpg`] = group.file;
  for (const group of plan.images) await writeChanged(join(media, group.file), group.bytes);
  const ownership = new Map((await json(join(snapshot, 'reel-covers.json'), [])).map(row => [row.shortcode, row.username]));
  const groups = plan.collections.map(group => {
    const usernames = [...new Set(group.members.map(id => ownership.get(id)).filter(Boolean))].sort();
    return { file: group.file, name: group.name, representative: group.representative, reels: group.members.length, profiles: usernames.length, usernames };
  });
  await save(join(snapshot, 'manual-cover-publication.json'), { schema_version: 1, mode: plan.mode, source_digest: plan.source_digest, superalbums: plan.superalbums, collections: plan.collections });
  await save(join(snapshot, 'media-aliases.json'), aliases);
  let removed = 0;
  for (const entry of await readdir(media, { withFileTypes: true })) {
    if (entry.isFile() && /\.(jpg|jpeg|png|webp)$/i.test(entry.name) && !isProfileImage(entry.name) && !keep.has(entry.name)) {
      await unlink(join(media, entry.name)); removed++;
    }
  }
  await unlink(join(snapshot, 'cover-fingerprints.json')).catch(error => { if (error.code !== 'ENOENT') throw error; });
  const analysis = { schema_version: 1, mode: plan.mode, source_digest: plan.source_digest, aliases, scanned: Object.keys(aliases).length, groups,
    input_signature: await coverSignature(snapshot) };
  await save(join(snapshot, 'cover-collections.json'), analysis);
  await unlink(join(snapshot, 'cover-analysis.json')).catch(error => { if (error.code !== 'ENOENT') throw error; });
  console.log(`Manual cover publication: ${groups.length} reference images for ${Object.keys(aliases).length} assigned reels; ${removed} obsolete website images removed.`);
  return { ...analysis, removed };
}

export async function verifyCollectionPublication(site, repo = resolve(site, '..')) {
  const plan = await collectionPlan(repo);
  const snapshot = join(site, 'snapshot');
  const manifest = await json(join(snapshot, 'manual-cover-publication.json'));
  if (manifest.mode !== 'manual_collections' || manifest.source_digest !== plan.source_digest) throw new Error('Manual cover collections changed or have not been published. Run npm run sync before building.');
  const aliases = await json(join(snapshot, 'media-aliases.json'));
  const collections = await json(join(snapshot, 'cover-collections.json'));
  if (collections.mode !== plan.mode || collections.source_digest !== plan.source_digest) throw new Error('Published cover collections are stale. Run npm run sync.');
  const expected = {};
  for (const group of plan.collections) {
    for (const id of group.members) expected[`${id}.jpg`] = group.file;
    if (digest(await readFile(join(snapshot, 'media', group.file))) !== group.image_digest) throw new Error('A published cover changed. Run npm run sync.');
  }
  if (digest(JSON.stringify(aliases)) !== digest(JSON.stringify(expected))) throw new Error('Published cover mappings are stale. Run npm run sync.');
  const allowed = new Set(plan.collections.map(group => group.file));
  for (const name of await readdir(join(snapshot, 'media'))) if (/\.(jpg|jpeg|png|webp)$/i.test(name) && !isProfileImage(name) && !allowed.has(name)) throw new Error('Obsolete website covers found. Run npm run sync to clean them.');
  return plan;
}
