import { mkdir, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { discover, isRateLimitText, launch } from './browser.mjs';
import { readJson, readProfileList, writeJson } from './store.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const listPath = join(root, '..', 'profiles', 'bots.md');
const requestedUsername = process.argv.find(arg => arg.startsWith('--username='))?.slice(11);
if (requestedUsername !== undefined && !/^[A-Za-z0-9._]{1,30}$/.test(requestedUsername)) {
  throw new Error('Invalid Instagram username.');
}

async function downloadCover(page, url, gridResponse) {
  const host = new URL(url).hostname;
  if (!/(^|\.)(cdninstagram\.com|fbcdn\.net|instagram\.com)$/i.test(host)) {
    throw new Error('Grid image is outside Instagram’s image hosts.');
  }
  const gridBytes = await gridResponse?.body().catch(() => null);
  if (isJpeg(gridBytes)) return gridBytes;

  const response = await page.request.get(url, { timeout: 15_000, maxRedirects: 0 });
  try {
    if (!response.ok()) throw new Error(`HTTP ${response.status()}`);
    const type = response.headers()['content-type'];
    if (!type?.startsWith('image/')) throw new Error('Grid image response was not an image.');
    const bytes = await response.body();
    if (isJpeg(bytes)) return bytes;
    const jpeg = await page.evaluate(async ({ type, data }) => {
      const image = new Image();
      image.src = `data:${type};base64,${data}`;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      canvas.getContext('2d').drawImage(image, 0, 0);
      return canvas.toDataURL('image/jpeg', 0.95).split(',')[1];
    }, { type, data: bytes.toString('base64') });
    return Buffer.from(jpeg, 'base64');
  } finally {
    await response.dispose();
  }
}

function isJpeg(bytes) {
  return bytes?.[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

async function collectCovers(page, username) {
  const base = join(root, 'data', username);
  const directory = join(base, 'covers');
  const manifest = join(base, 'covers.json');
  await mkdir(directory, { recursive: true });
  const files = new Set(await readdir(directory));
  const records = new Map((await readJson(manifest, [])).map(record => [record.shortcode, record]));
  const attempted = new Map();
  const downloads = new Map();
  const gridResponses = new Map();
  const rememberImage = (response) => {
    if (response.request().resourceType() !== 'image' || !response.ok()) return;
    if (!response.headers()['content-type']?.startsWith('image/jpeg')) return;
    gridResponses.set(response.url(), response);
    if (gridResponses.size > 128) gridResponses.delete(gridResponses.keys().next().value);
  };

  async function saveCover(shortcode, file, coverUrl) {
    const target = join(directory, file);
    const temporary = `${target}.${process.pid}.tmp`;
    try {
      await writeFile(temporary, await downloadCover(page, coverUrl, gridResponses.get(coverUrl)));
      await rename(temporary, target);
      files.add(file);
      records.get(shortcode).cover_file = file;
      records.get(shortcode).cover_url = coverUrl;
      console.log(`@${username} reel ${shortcode}: cover saved (${file}).`);
    } catch (error) {
      console.warn(`@${username} ${shortcode}: ${error.message}`);
      await rm(temporary, { force: true }).catch(cleanupError => console.warn(cleanupError.message));
    }
  }

  let result;
  page.on('response', rememberImage);
  try {
    result = await discover(page, username, 'reel', async (items) => {
      for (const { shortcode, url, cover_url } of items) {
        if (!/^[\w-]+$/.test(shortcode)) continue;
        const file = `${shortcode}.jpg`;
        const previous = records.get(shortcode);
        const saved = files.has(file);
        records.set(shortcode, {
          shortcode, url, cover_url: saved ? previous?.cover_url || cover_url : cover_url || previous?.cover_url || null,
          cover_file: saved ? file : null
        });
        if (saved || !cover_url || downloads.has(shortcode) || attempted.get(shortcode) === cover_url) continue;
        if (downloads.size >= 5) await Promise.race(downloads.values());
        attempted.set(shortcode, cover_url);
        const task = saveCover(shortcode, file, cover_url).finally(() => downloads.delete(shortcode));
        downloads.set(shortcode, task);
      }
      await writeJson(manifest, [...records.values()]);
    }, { gridCovers: true });
  } finally {
    page.off('response', rememberImage);
    await Promise.all(downloads.values());
    await writeJson(manifest, [...records.values()]);
  }
  const covered = result.items.filter(({ shortcode }) => records.get(shortcode)?.cover_file).length;
  console.log(`@${username}: ${covered}/${result.items.length} reel covers saved.`);
  if (!result.complete) throw new Error(result.error);
  if (covered !== result.items.length) process.exitCode = 1;
}

let profiles;
try { profiles = requestedUsername ? [requestedUsername] : await readProfileList(listPath); }
catch (error) {
  if (error.code !== 'ENOENT') throw error;
  throw new Error('Create profiles/bots.md with one Instagram profile URL per line.');
}
if (!profiles.length) throw new Error('No Instagram profile URLs found in profiles/bots.md.');

const { context, page } = await launch(root, { headless: true });
try {
  for (const [index, username] of profiles.entries()) {
    console.log(`[${index + 1}/${profiles.length}] @${username}`);
    try {
      await collectCovers(page, username);
    } catch (error) {
      const message = context.rateLimitError || error.message;
      if (isRateLimitText(message) || /login|checkpoint|temporary limit/i.test(message)) throw new Error(message);
      process.exitCode = 1;
      console.warn(`@${username}: ${message}`);
    }
  }
} finally {
  await context.close();
}
