import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { unavailableReelEvidence, inspectUnavailableReel } from '../src/reel-unavailability.mjs';
import { captureItemOwner } from '../src/browser.mjs';

const reel = 'https://www.instagram.com/reel/EXAMPLE/';
const message = "Sorry, this page isn't available. The link you followed may be broken, or the page may have been removed. Go back to Instagram.";
const snapshot = { final_url: reel, main_text: message, home_recovery_link: true, has_video: false, has_video_metadata: false };

test('recognizes the observed soft-error panel while requiring matching URL, recovery link and no media', () => {
  assert.equal(unavailableReelEvidence(snapshot, reel).source, 'rendered_unavailable_reel_panel');
  assert.ok(unavailableReelEvidence({ ...snapshot, main_text: message.replace("isn't", 'isn\u2019t') }, reel));
  for (const changed of [
    { final_url: 'https://www.instagram.com/reel/OTHER/' },
    { final_url: 'https://www.instagram.com/accounts/login/' },
    { final_url: 'https://www.instagram.com/challenge/' },
    { final_url: 'https://www.instagram.com/explore/' },
    { final_url: 'https://other.example/reel/EXAMPLE/' },
    { home_recovery_link: false }, { has_video: true }, { has_video_metadata: true },
    { main_text: "Sorry, this page isn't available." },
    { main_text: 'Try again later. Too many requests.' },
    { main_text: 'A caption quoting: ' + message }
  ]) assert.equal(unavailableReelEvidence({ ...snapshot, ...changed }, reel), null);
});

test('a redirected unavailable profile is deletion evidence, while a readable profile is not', () => {
  for (const username of ['rokymental.1114', '__deleted__example']) {
    const result = unavailableReelEvidence({ ...snapshot, final_url: `https://www.instagram.com/${username}/` }, reel);
    assert.equal(result.destination_type, 'profile');
    assert.equal(result.source, 'rendered_unavailable_profile_panel');
  }
  assert.equal(unavailableReelEvidence({ ...snapshot, final_url: 'https://www.instagram.com/new.name/', main_text: 'new.name 10 posts 100 followers', home_recovery_link: false }, reel), null);
});

test('identifies the actual rendered HTTP-200 panel in a local browser fixture', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.route('https://www.instagram.com/**', route => route.fulfill({ status: 200, contentType: 'text/html', body: `<main><div>Sorry, this page isn't available.</div><div>The link you followed may be broken, or the page may have been removed. <a href="/">Go back to Instagram.</a></div></main>` }));
    assert.equal((await page.goto(reel)).status(), 200);
    assert.ok(await inspectUnavailableReel(page, reel));
    await page.setContent(`<main>${message}<a href="/">Go back to Instagram.</a><video></video></main>`);
    assert.equal(await inspectUnavailableReel(page, reel), null);
    await page.setContent(`<meta property="og:video" content="https://example.test/video"><main>${message}<a href="/">Go back to Instagram.</a></main>`);
    assert.equal(await inspectUnavailableReel(page, reel), null);
  } finally { await browser.close(); }
});

test('recognizes an HTTP-200 unavailable profile after a client-side reel redirect in a local browser fixture', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    const destination = 'https://www.instagram.com/rokymental.1114/';
    await page.route('https://www.instagram.com/**', route => {
      if (route.request().url() === reel) return route.fulfill({ status: 200, contentType: 'text/html', body: `<script>location.replace(${JSON.stringify(destination)})</script>` });
      return route.fulfill({ status: 200, contentType: 'text/html', body: `<main>${message}<a href="/">Go back to Instagram.</a></main>` });
    });
    assert.equal((await page.goto(reel)).status(), 200);
    await page.waitForURL(destination, { waitUntil: 'domcontentloaded' });
    assert.equal(page.url(), destination);
    const evidence = await inspectUnavailableReel(page, reel);
    assert.equal(evidence.destination_type, 'profile');
    assert.equal(evidence.final_url, destination);
  } finally { await browser.close(); }
});

test('owner extraction can reuse an already-open reel without a second request', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    let visits = 0;
    await page.route('https://www.instagram.com/**', route => {
      visits++;
      return route.fulfill({ contentType: 'text/html', body: '<meta property="og:description" content="12 likes, 3 comments - new.name: caption"><main><article>Readable reel</article></main>' });
    });
    await page.goto(reel);
    const owner = await captureItemOwner(page, { url: reel, shortcode: 'EXAMPLE' }, { navigate: false });
    assert.equal(owner.poster_username, 'new.name');
    assert.equal(visits, 1);
  } finally { await browser.close(); }
});
