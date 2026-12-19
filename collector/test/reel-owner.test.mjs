import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { reelOwnerFromScripts } from '../src/reel-owner.mjs';
import { captureItemOwner } from '../src/browser.mjs';

test('selects the requested media owner, excluding viewer, commenters and suggested reels', () => {
  const script = JSON.stringify({
    viewer: { username: 'viewer.name' },
    feed: [{ code: 'OTHER', user: { username: 'suggested.owner' } },
      { code: 'REQUESTED', user: { username: 'memespec.hq' }, comments: [{ user: { username: 'commenter' } }] }]
  });
  const owner = reelOwnerFromScripts([script], 'REQUESTED');
  assert.equal(owner.poster_username, 'memespec.hq');
  assert.equal(owner.source, 'embedded_media_user');
  assert.equal(owner.evidence.media_shortcode, 'REQUESTED');
});

test('supports nested JSON payloads, shortcode fields and repeated records for the same owner', () => {
  const payload = { result: { data: { xig_fetch_media: { code: 'EXAMPLE', user: { username: 'new.name' } },
    graphql: { shortcode: 'EXAMPLE', owner: { username: 'NEW.NAME' } } } } };
  const owner = reelOwnerFromScripts(['not JSON', JSON.stringify({ payload: JSON.stringify(payload) })], 'EXAMPLE');
  assert.equal(owner.poster_username.toLowerCase(), 'new.name');
  assert.equal(owner.evidence.owner_paths.length, 2);
});

test('does not guess from unrelated records and refuses conflicting owners for the target reel', () => {
  assert.equal(reelOwnerFromScripts([JSON.stringify({ username: 'viewer', media: { code: 'OTHER', user: { username: 'other' } } })], 'EXAMPLE'), null);
  assert.throws(() => reelOwnerFromScripts([JSON.stringify([
    { code: 'EXAMPLE', user: { username: 'first' } },
    { shortcode: 'EXAMPLE', owner: { username: 'second' } }
  ])], 'EXAMPLE'), /Conflicting owners/);
});

test('browser extracts the owner from a localized reel with a username link lacking href', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    const reel = 'https://www.instagram.com/reels/EXAMPLE/';
    const media = { result: { data: { xig_fetch_media: { code: 'EXAMPLE', user: { username: 'memespec.hq' } },
      recommendations: [{ code: 'OTHER', user: { username: 'suggested.owner' } }] } } };
    await page.route('https://www.instagram.com/**', route => route.fulfill({ contentType: 'text/html', body:
      `<meta property="og:description" content="日本語のキャプション - 2026年9月28日、memespec.hq"><main><article><a role="link">memespec.hq</a><div>日本語のキャプション</div><a role="link">suggested.owner</a></article></main><script type="application/json">${JSON.stringify(media)}</script>` }));
    await page.goto(reel);
    const owner = await captureItemOwner(page, { url: reel, shortcode: 'EXAMPLE' }, { navigate: false });
    assert.equal(owner.poster_username, 'memespec.hq');
    assert.equal(owner.source, 'embedded_media_user');
    await page.setContent('<main><a href="/viewer/" aria-label="Profile"></a><article>Readable text with no owner evidence</article></main>');
    await assert.rejects(captureItemOwner(page, { url: reel, shortcode: 'EXAMPLE' }, { navigate: false }), /no poster username/);
  } finally { await browser.close(); }
});
