import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { captureProfile, captureItemOwner, discover, captureItem } from '../src/browser.mjs';
import { profileFromSnapshot, itemFromSnapshot } from '../src/model.mjs';
import { mergeDiscoveryItems } from '../src/store.mjs';
import { savedReelRows } from '../../website/lib/saved-observations.mjs';
import { createCoverCollector, coverStatus } from '../src/batch.mjs';
import { mkdtemp, readFile, rm, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('one grid visit saves engagement and covers together, reuses images and detects missing files', async t => {
  const collectorRoot = await mkdtemp(join(tmpdir(), 'dedgram-grid-covers-'));
  t.after(() => rm(collectorRoot, { recursive: true, force: true }));
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    const jpeg = await page.screenshot({ type: 'jpeg' });
    const cover = 'https://test.cdninstagram.com/combined.jpg';
    await page.route(cover, route => route.fulfill({ contentType: 'image/jpeg', body: jpeg }));
    let gridVisits = 0;
    await page.route('https://www.instagram.com/**', route => {
      gridVisits++;
      return route.fulfill({ contentType: 'text/html', body: `<main>
        <a href="/example/reel/COMBINED/"><img src="${cover}" width="100" height="100">
          <div><svg aria-label="View Count Icon"></svg>1.2M</div>
          <ul hidden><li>103K<span class="xlsotpv xhvdbge"></span></li><li>0<span class="x100pdo0"></span></li></ul>
        </a></main>` });
    });
    const covers = await createCoverCollector(page, 'example', { collectorRoot });
    let result;
    try {
      result = await discover(page, 'example', 'reel', items => covers.onProgress(items),
        { gridEngagement: true, gridCovers: true, pauseMs: 0 });
    } finally { await covers.finish(); }
    assert.equal(gridVisits, 1);
    assert.equal(result.complete, true);
    assert.equal(result.items[0].grid_views_raw, '1.2M');
    assert.equal(result.items[0].grid_engagement.likes.value, 103000);
    assert.equal(result.items[0].grid_engagement.comments.value, 0);
    assert.equal(result.items[0].cover_url, cover);
    assert.deepEqual(await coverStatus('example', result.items, collectorRoot), { total: 1, saved: 1, missing: [] });
    const file = join(collectorRoot, 'data/example/covers/COMBINED.jpg');
    assert.deepEqual(await readFile(file), jpeg);
    const rerun = await createCoverCollector(page, 'example', { collectorRoot,
      download: () => { throw new Error('Existing covers should be reused'); } });
    await rerun.onProgress(result.items);
    await rerun.finish();
    assert.deepEqual(await readFile(file), jpeg);
    assert.equal(page.listenerCount('response'), 0);
    await unlink(file);
    assert.deepEqual(await coverStatus('example', result.items, collectorRoot), { total: 1, saved: 0, missing: ['COMBINED'] });
  } finally { await browser.close(); }
});

test('bottom-up discovery defers URLs until the bottom and finishes at the top', async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  await page.route('https://www.instagram.com/**', route => route.fulfill({
    contentType: 'text/html',
    body: '<main><a href="/reel/NEW/">new</a><div style="height:2500px"></div><a href="/reel/OLD/">old</a></main>'
  }));
  try {
    let firstCaptureY = null;
    let seekingUpdates = 0;
    const result = await discover(page, 'example', 'reel', async (items, complete, error, scan) => {
      if (scan?.phase === 'seeking_bottom') { seekingUpdates++; assert.equal(items.length, 0); }
      if (items.length && firstCaptureY === null) firstCaptureY = await page.evaluate(() => window.scrollY);
    }, { bottomUp: true, pauseMs: 0, maxPasses: 40 });
    assert.equal(result.complete, true);
    assert(firstCaptureY > 0);
    assert(seekingUpdates > 0);
    assert.deepEqual(result.items.map(item => item.shortcode), ['OLD', 'NEW']);
    assert.equal(await page.evaluate(() => window.scrollY), 0);
  } finally { await browser.close(); }
});

test('grid engagement reads mounted hover labels without hovering or opening reels', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    const requests = [];
    await page.route('https://www.instagram.com/**', route => {
      requests.push(new URL(route.request().url()).pathname);
      return route.fulfill({ contentType: 'text/html', body: `<main>
        <a href="/example/reel/REEL1/"><div><svg aria-label="View Count Icon"></svg>1.2M</div>
          <ul hidden><li>103K<span class="xlsotpv xhvdbge"></span></li><li>0<span class="x100pdo0 xhvdbge"></span></li></ul>
        </a>
        <a href="/example/reel/REEL2/">42 views<ul hidden><li>671<span class="x100pdo0 xhvdbge"></span></li></ul></a>
        <a href="/example/reel/REEL3/">13 views</a>
      </main><script>window.tileHovers = 0;
        document.querySelectorAll('a').forEach(a => a.addEventListener('mouseenter', () => window.tileHovers++));
      </script>` });
    });
    const result = await discover(page, 'example', 'reel', async () => {}, { gridEngagement: true, pauseMs: 0 });
    assert.equal(result.complete, true);
    const [first, second, third] = result.items;
    assert.equal(first.url, 'https://www.instagram.com/reel/REEL1/');
    assert.equal(first.grid_views_raw, '1.2M');
    assert.equal(first.grid_engagement.likes.raw, '103K');
    assert.equal(first.grid_engagement.likes.approximate, true);
    assert.equal(first.grid_engagement.comments.value, 0);
    assert.equal(second.grid_engagement.likes, undefined);
    assert.equal(second.grid_engagement.comments.value, 671);
    assert.equal(third.grid_engagement, undefined);
    const [merged] = mergeDiscoveryItems([first], [{ url: first.url, grid_engagement: {
      likes: { value: 104000, raw: '104K', approximate: true }
    } }], true);
    const [gridRow, existingRow] = savedReelRows({ reel: { items: [merged, second] } },
      [{ url: second.url, kind: 'reel', comments: { value: 672, source: 'dom_action_control' } }]);
    assert.equal(gridRow.likes.raw, '104K');
    assert.equal(gridRow.comments.value, 0);
    assert.equal(gridRow.status, 'pending');
    assert.equal(existingRow.comments.value, 672);
    assert.equal(await page.evaluate(() => window.tileHovers), 0);
    assert.deepEqual(requests, ['/example/reels/']);
  } finally { await browser.close(); }
});

test('browser adapter collects a profile, both grids, and a direct item page', async () => {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();
  await context.route('https://www.instagram.com/**', async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    let html;
    if (pathname === '/edlt.shox/') html = `<main><header>edlt.shox\n0 posts\n20.7K followers\n0 following\nTest bio\nFollow<button aria-label="Options">Options</button></header><a href="/p/POST1/">post</a></main><script>document.querySelector('button').onclick=()=>{const d=document.createElement('div'); d.innerHTML='<button>About this account</button>';document.body.append(d);d.querySelector('button').onclick=()=>{const x=document.createElement('div');x.setAttribute('role','dialog');x.innerText='About this account\\nDate joined\\nSeptember 2026\\nAccount based in\\nTajikistan';document.body.append(x)}};</script>`;
    else if (pathname === '/edlt.shox/reels/') html = '<main><a href="/reel/REEL1/">1.2K views</a><a href="/reel/SENSITIVE/"><svg aria-label="Sensitive content overlay icon"></svg></a></main>';
    else if (pathname === '/reel/REEL1/') html = '<meta property="og:description" content="12 likes, 3 comments - edlt.shox: hello #tag"><main><article><h1>hello #tag</h1><time datetime="2026-10-01T00:00:00Z"></time>1.2K views</article></main>';
    else html = '<main>empty</main>';
    await route.fulfill({ status: 200, contentType: 'text/html', body: html });
  });
  try {
    const profile = profileFromSnapshot('edlt.shox', await captureProfile(page, 'edlt.shox'));
    assert.equal(profile.followers_count.value, 20700);
    assert.equal(profile.account_based_in, 'Tajikistan');
    const posts = await discover(page, 'edlt.shox', 'post', async () => {}, { maxPasses: 8 });
    const reels = await discover(page, 'edlt.shox', 'reel', async () => {}, { maxPasses: 8 });
    assert.equal(posts.items.length, 1);
    assert.equal(reels.items.length, 2);
    assert.match(reels.items.find((entry) => entry.shortcode === 'SENSITIVE').grid_views_issue, /Sensitive Content overlay/);
    const item = itemFromSnapshot(reels.items[0], await captureItem(page, reels.items[0]));
    assert.equal(item.status, 'complete');
    assert.equal(item.likes.value, 12);
    assert.equal(item.comments.value, 3);
    const owner = await captureItemOwner(page, reels.items[0]);
    assert.equal(owner.poster_username, 'edlt.shox');
  } finally { await browser.close(); }
}, { timeout: 40000 });

test('username-change evidence reads a renamed poster from a reel page', async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  await page.route('https://www.instagram.com/**', (route) => route.fulfill({
    contentType: 'text/html',
    body: '<meta property="og:description" content="12 likes, 3 comments - new.name on October 1, 2026: caption"><main><article>12 likes, 3 comments - new.name on October 1, 2026: caption</article></main>'
  }));
  try {
    const owner = await captureItemOwner(page, { shortcode: 'REEL1', url: 'https://www.instagram.com/reel/REEL1/' });
    assert.equal(owner.poster_username, 'new.name');
    assert.equal(owner.source, 'og_description');
  } finally { await browser.close(); }
}, { timeout: 20000 });

test('a post grid containing only reels confirms zero standalone posts', async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  await page.route('https://www.instagram.com/example/', (route) => route.fulfill({
    contentType: 'text/html', body: '<main><a href="/reel/REEL1/">A reel</a></main>'
  }));
  try {
    const result = await discover(page, 'example', 'post', async () => {}, { maxPasses: 8 });
    assert.equal(result.items.length, 0);
    assert.equal(result.complete, true);
  } finally { await browser.close(); }
}, { timeout: 20000 });

test('a long reel grid can finish after more than 240 scroll passes', async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 800, height: 800 } });
  await page.route('https://www.instagram.com/large/reels/', (route) => route.fulfill({
    contentType: 'text/html',
    body: '<main><a href="/reel/ONE/">1,234</a><div style="height:200000px"></div></main>'
  }));
  try {
    const result = await discover(page, 'large', 'reel', async () => {}, { pauseMs: 0 });
    assert.equal(result.complete, true);
    assert.equal(result.items.length, 1);
  } finally { await browser.close(); }
}, { timeout: 30000 });

test('cover discovery pairs grid images with canonical reel URLs without reading metrics or opening reels', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    const navigations = [];
    const cover = 'https://test.cdninstagram.com/cover.svg';
    await page.route(cover, route => route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="160"><rect width="120" height="160"/></svg>'
    }));
    await page.route('https://www.instagram.com/**', route => {
      navigations.push(new URL(route.request().url()).pathname);
      return route.fulfill({ contentType: 'text/html', body: `<main>
        <div><img src="${cover}"><a href="/example/reel/TEST1/">800 views</a></div>
        <a href="/example/reel/TEST2/">12 views</a>
      </main>` });
    });
    const result = await discover(page, 'example', 'reel', async () => {}, { gridCovers: true, pauseMs: 0 });
    assert.equal(result.complete, true);
    assert.deepEqual(result.items, [
      { url: 'https://www.instagram.com/reel/TEST1/', shortcode: 'TEST1', kind: 'reel', cover_url: cover },
      { url: 'https://www.instagram.com/reel/TEST2/', shortcode: 'TEST2', kind: 'reel', cover_url: null }
    ]);
    assert.deepEqual(navigations, ['/example/reels/']);
  } finally { await browser.close(); }
});
