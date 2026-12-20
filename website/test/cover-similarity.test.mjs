import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import jpeg from 'jpeg-js';
import { prepareCoverSimilarity } from '../lib/cover-similarity.mjs';
import { manualCoverStore } from '../lib/manual-covers.mjs';

test('similarity reuses fingerprints, reranks new references, and sorting never writes group data', async () => {
  const root = await mkdtemp(join(tmpdir(), 'cover-ranking-'));
  try {
    const records = [];
    for (const [id, value] of [['a', 80], ['b', 220], ['c', 82]]) {
      const file = join(root, `${id}.jpg`);
      await writeFile(file, jpeg.encode({ width: 24, height: 24, data: Buffer.alloc(24 * 24 * 4, value) }, 90).data);
      records.push({ id, file, username: 'one', relativeFile: `${id}.jpg` });
    }
    const cacheFile = join(root, 'cache.json'), legacyFile = join(root, 'legacy.json');
    const first = await prepareCoverSimilarity(records, cacheFile, legacyFile);
    assert.equal(first.stats.decoded, 3);
    assert.deepEqual(first.rank('a', records).map(row => row.id), ['a', 'c', 'b']);
    assert.equal(first.rank('b', records)[0].id, 'b');
    const cached = await prepareCoverSimilarity(records, cacheFile, legacyFile);
    assert.equal(cached.stats.decoded, 0);
    const contents = JSON.parse(await readFile(cacheFile));
    await writeFile(legacyFile, JSON.stringify(contents.fingerprints));
    await rm(cacheFile);
    const imported = await prepareCoverSimilarity(records, cacheFile, legacyFile);
    assert.equal(imported.stats.decoded, 0);
    assert.equal(imported.stats.reused, 3);
    const groupsFile = join(root, 'groups.json');
    await manualCoverStore(records, groupsFile);
    const before = await readFile(groupsFile, 'utf8');
    const store = await manualCoverStore(records, groupsFile, { similarity: imported });
    assert.equal(store.view().order, 'similarity');
    assert.deepEqual(store.view().candidates.map(row => row.id), ['c', 'b']);
    await store.mutate({ revision: store.view().revision, action: 'order', order: 'catalog' });
    assert.equal(await readFile(groupsFile, 'utf8'), before);
    await writeFile(records[1].file, jpeg.encode({ width: 24, height: 24, data: Buffer.alloc(24 * 24 * 4, 83) }, 90).data);
    assert.equal((await prepareCoverSimilarity(records, cacheFile, legacyFile)).stats.decoded, 1);
  } finally { await rm(root, { recursive: true, force: true }); }
});
