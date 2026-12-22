import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { publishCollections, verifyCollectionPublication } from '../lib/collection-publication.mjs';
import { save, json } from '../lib/incremental.mjs';

async function fixture(fn) {
  const repo = await mkdtemp(join(tmpdir(), 'manual-publication-'));
  const site = join(repo, 'website'), media = join(site, 'snapshot/media');
  const decisions = join(repo, 'data/database/manual-cover-groups.json');
  await mkdir(media, { recursive: true });
  const originals = join(repo, 'collector/data/example/covers');
  await mkdir(originals, { recursive: true });
  for (const id of ['a', 'b', 'c', 'd', 'e']) await writeFile(join(originals, `${id}.jpg`), `original-${id}`);
  const document = { schema_version: 1, groups: [{ representative: 'a', name: 'Collection A', members: ['a', 'b'] }],
    miscellaneous: [{ id: 'c' }], active: { representative: 'd', members: ['d'] },
    mappings: Object.fromEntries(['a', 'b', 'c', 'd', 'e'].map(id => [id, { cover_file: `collector/data/example/covers/${id}.jpg` }])) };
  await save(decisions, document);
  await save(join(site, 'snapshot/reel-covers.json'), [{ shortcode: 'a', username: 'one' }, { shortcode: 'b', username: 'two' }]);
  try { await fn({ repo, site, media, originals, decisions, document }); }
  finally { await rm(repo, { recursive: true, force: true }); }
}

test('publication carries superalbum membership and detects assignment changes', () => fixture(async f => {
  f.document.superalbums = [{ id: 'parent', name: 'Animals' }];
  f.document.groups[0].superalbum_id = 'parent';
  f.document.active.superalbum_id = 'parent';
  f.document.drafts = [{ representative: 'e', members: ['e'], superalbum_id: 'parent' }];
  await save(f.decisions, f.document);
  await publishCollections(f.site, f.repo);
  const manifest = await json(join(f.site, 'snapshot/manual-cover-publication.json'));
  assert.deepEqual(manifest.superalbums, [{ id: 'parent', name: 'Animals', members: ['a', 'b', 'd', 'e'] }]);
  await verifyCollectionPublication(f.site, f.repo);
  delete f.document.active.superalbum_id;
  await save(f.decisions, f.document);
  await assert.rejects(verifyCollectionPublication(f.site, f.repo), /changed/);
}));

test('publication retains only completed references, maps all members and preserves every collector original', () => fixture(async f => {
  for (const id of ['a', 'b', 'c', 'd', 'e']) await writeFile(join(f.media, `${id}.jpg`), 'old copy');
  await writeFile(join(f.media, 'avatar-example.jpg'), 'existing non-cover');
  await save(join(f.site, 'snapshot/cover-analysis.json'), { legacy: true });
  await save(join(f.site, 'snapshot/cover-fingerprints.json'), {});
  const before = await readFile(f.decisions, 'utf8');
  const result = await publishCollections(f.site);
  assert.equal(result.groups.length, 1);
  assert.equal(result.removed, 5);
  assert.deepEqual(await readdir(f.media), ['avatar-example.jpg', 'collection-a.jpg']);
  assert.equal(await readFile(join(f.media, 'collection-a.jpg'), 'utf8'), 'original-a');
  assert.deepEqual(result.aliases, { 'a.jpg': 'collection-a.jpg', 'b.jpg': 'collection-a.jpg' });
  assert.deepEqual(result.groups[0].usernames, ['one', 'two']);
  assert.equal(await readFile(f.decisions, 'utf8'), before);
  assert.deepEqual(await readdir(f.originals), ['a.jpg', 'b.jpg', 'c.jpg', 'd.jpg', 'e.jpg']);
  for (const id of ['a', 'b', 'c', 'd', 'e']) assert.equal(await readFile(join(f.originals, `${id}.jpg`), 'utf8'), `original-${id}`);
  await verifyCollectionPublication(f.site);
  assert.equal((await publishCollections(f.site)).removed, 0);
}));

test('changing a completed reference requires sync and replaces its old published image', () => fixture(async f => {
  await publishCollections(f.site);
  f.document.active.name = 'Work in progress';
  await save(f.decisions, f.document);
  await verifyCollectionPublication(f.site);
  f.document.groups[0].representative = 'b';
  await save(f.decisions, f.document);
  await assert.rejects(verifyCollectionPublication(f.site), /Run npm run sync/);
  await publishCollections(f.site);
  assert.deepEqual(await readdir(f.media), ['collection-b.jpg']);
  const map = await json(join(f.site, 'snapshot/media-aliases.json'));
  assert.equal(map['a.jpg'], 'collection-b.jpg');
  await verifyCollectionPublication(f.site);
}));

test('invalid or missing decisions fail before deleting existing website images', () => fixture(async f => {
  await writeFile(join(f.media, 'old.jpg'), 'keep until validated');
  f.document.mappings.a.cover_file = '../outside.jpg';
  await save(f.decisions, f.document);
  await assert.rejects(publishCollections(f.site), /Missing original collector image path/);
  assert.equal(await readFile(join(f.media, 'old.jpg'), 'utf8'), 'keep until validated');
  await rm(f.decisions);
  await assert.rejects(publishCollections(f.site), /Cannot read manual cover decisions/);
  assert.equal(await readFile(join(f.media, 'old.jpg'), 'utf8'), 'keep until validated');
}));

test('each collection keeps its own reference even for identical bytes; no completed groups publishes no covers', () => fixture(async f => {
  await writeFile(join(f.originals, 'b.jpg'), 'original-a');
  f.document.groups = [{ representative: 'a', members: ['a'] }, { representative: 'b', members: ['b'] }];
  await save(f.decisions, f.document);
  await publishCollections(f.site);
  assert.deepEqual(await readdir(f.media), ['collection-a.jpg', 'collection-b.jpg']);
  f.document.groups = [];
  await save(f.decisions, f.document);
  await publishCollections(f.site);
  assert.deepEqual(await readdir(f.media), []);
  await verifyCollectionPublication(f.site);
}));
