import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { savedReelUrls } from '../src/saved-reel-urls.mjs';

async function fixture(fn) {
  const workspace = await mkdtemp(join(tmpdir(), 'dedgram-saved-reels-'));
  const put = async (name, value) => {
    const path = join(workspace, name);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, JSON.stringify(value));
  };
  try { await fn(join(workspace, 'collector'), put); }
  finally { await rm(workspace, { recursive: true, force: true }); }
}
const url = code => `https://www.instagram.com/reel/${code}/`;

test('empty detailed items still use saved grid and historical grid reels', () => fixture(async (root, put) => {
  await put('collector/data/example/items.json', []);
  await put('collector/data/example/discovery.json', { reel: {
    items: [{ url: url('GRID1') }], historical_items: [{ shortcode: 'GRID2' }]
  } });
  const result = await savedReelUrls(root, 'example');
  assert.deepEqual(result.records.map(record => record.url), [url('GRID1'), url('GRID2')]);
  assert.ok(result.records.every(record => record.source.includes('discovery.json')));
}));

test('canonical URLs prevent duplicate variants from satisfying the two-reel requirement', () => fixture(async (root, put) => {
  await put('collector/data/example/items.json', [
    { kind: 'reel', url: 'https://instagram.com/reel/SAME?igsh=ignored' },
    { kind: 'reel', url: url('SAME') }
  ]);
  await put('collector/data/example/discovery.json', { reel: { items: [{ url: 'https://www.instagram.com/example/reel/SAME/' }] } });
  assert.equal((await savedReelUrls(root, 'example')).records.length, 1);
  await put('website/snapshot/example/discovery.json', { reel: { items: [{ url: url('OTHER') }] } });
  const result = await savedReelUrls(root, 'example');
  assert.deepEqual(result.records.map(record => record.url), [url('SAME'), url('OTHER')]);
  assert.match(result.records[1].source, /^website\/snapshot\//);
}));

test('collector history provides URLs missing from current data and the website snapshot', () => fixture(async (root, put) => {
  await put('collector/data/example/history/2026-12-01/items.json', [{ kind: 'reel', shortcode: 'HISTORY1' }]);
  await put('collector/data/example/history/2026-12-01/discovery.json', { reel: { items: [{ url: url('HISTORY2') }] } });
  const result = await savedReelUrls(root, 'example');
  assert.deepEqual(result.records.map(record => record.url), [url('HISTORY1'), url('HISTORY2')]);
  assert.ok(result.records.every(record => record.source.includes('/history/')));
}));

test('cover records are usable, while post links and unrelated hosts are not', () => fixture(async (root, put) => {
  await put('collector/data/example/items.json', [
    { kind: 'post', shortcode: 'NOT_A_REEL', url: 'https://www.instagram.com/p/NOT_A_REEL/' },
    { url: 'https://other.example/reel/INVALID/' }
  ]);
  await put('collector/data/example/covers.json', [{ shortcode: 'COVER1' }, { shortcode: 'COVER2' }]);
  assert.deepEqual((await savedReelUrls(root, 'example')).records.map(record => record.url), [url('COVER1'), url('COVER2')]);
}));

test('missing records remain empty and malformed files produce an explicit warning', () => fixture(async (root, put) => {
  assert.deepEqual(await savedReelUrls(root, 'missing'), { records: [], warnings: [] });
  await put('collector/data/example/items.json', {});
  await put('collector/data/example/discovery.json', { reel: { items: [{ shortcode: 'ONE' }] } });
  const result = await savedReelUrls(root, 'example');
  assert.equal(result.records.length, 1);
  assert.match(result.warnings[0], /items.json: expected an array/);
}));
