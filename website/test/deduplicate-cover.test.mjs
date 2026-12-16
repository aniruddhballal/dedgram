import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import jpeg from 'jpeg-js';
import { deduplicateCovers } from '../scripts/deduplicate-cover.mjs';

const image = value => jpeg.encode({ width: 24, height: 24, data: Buffer.alloc(24 * 24 * 4, value) }, 90).data;
test('exact duplicates share a file while counts survive repeated runs and sync updates', async () => {
  const root = await mkdtemp(join(tmpdir(), 'cover-dedup-'));
  try {
    await mkdir(join(root, 'media'));
    const json = (file, value) => writeFile(join(root, file), JSON.stringify(value));
    await json('index.json', { profile_keys: [] });
    await json('reel-covers.json', [
      { shortcode: 'a', username: 'one' }, { shortcode: 'b', username: 'two' },
      { shortcode: 'c', username: 'two' }
    ]);
    await writeFile(join(root, 'media/a.jpg'), image(100));
    await writeFile(join(root, 'media/b.jpg'), image(100));
    await writeFile(join(root, 'media/c.jpg'), image(102));
    const first = await deduplicateCovers(root);
    assert.equal(first.removed, 1);
    assert.deepEqual(first.reusedCovers.groups[0].usernames, ['one', 'two']);
    assert.deepEqual(await readdir(join(root, 'media')), ['a.jpg', 'c.jpg']);
    assert.equal(first.aliases['b.jpg'], 'a.jpg');
    assert.deepEqual(first.reusedCovers.groups.map(({ reels, profiles }) => ({ reels, profiles })), [{ reels: 3, profiles: 2 }]);
    const second = await deduplicateCovers(root);
    assert.equal(second.removed, 0);
    assert.deepEqual(second.reusedCovers, first.reusedCovers);
    // Sync supplies a changed image under its original reel filename.
    await writeFile(join(root, 'media/b.jpg'), image(240));
    const third = await deduplicateCovers(root);
    assert.equal(third.aliases['b.jpg'], undefined);
    assert.equal(third.reusedCovers.scanned, 3);
    assert.equal(third.reusedCovers.groups[0].reels, 2);
    assert.equal(JSON.parse(await readFile(join(root, 'cover-analysis.json'))).reusedCovers.scanned, 3);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('missing retained images abort before any duplicate files are deleted', async () => {
  const root = await mkdtemp(join(tmpdir(), 'cover-dedup-missing-'));
  try {
    await mkdir(join(root, 'media'));
    await writeFile(join(root, 'media/a.jpg'), image(100));
    await writeFile(join(root, 'media/b.jpg'), image(100));
    await writeFile(join(root, 'media-aliases.json'), JSON.stringify({ 'lost.jpg': 'missing.jpg' }));
    await assert.rejects(deduplicateCovers(root), /Missing retained image/);
    assert.deepEqual(await readdir(join(root, 'media')), ['a.jpg', 'b.jpg']);
  } finally { await rm(root, { recursive: true, force: true }); }
});
