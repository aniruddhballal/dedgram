import { mkdir, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { discover, isRateLimitText, launch } from './browser.mjs';
import { readJson, readProfileList, writeJson } from './store.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const listPath = join(root, '..', 'profiles', 'bots-cover.md');

async function downloadCover(page, url) {
  const host = new URL(url).hostname;
  if (!/(^|\.)(cdninstagram\.com|fbcdn\.net|instagram\.com)$/i.test(host)) {
    throw new Error('Grid image is outside Instagram’s image hosts.');
  }
  const response = await page.request.get(url, { timeout: 15_000, maxRedirects: 0 });
  try {
    if (!response.ok()) throw new Error(`HTTP ${response.status()}`);
    const type = response.headers()['content-type'];
    if (!type?.startsWith('image/')) throw new Error('Grid image response was not an image.');
    const bytes = await response.body();
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return bytes;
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

async function collectCovers(page, username) {
  const base = join(root, 'data', username);
  const directory = join(base, 'covers');
  const manifest = join(base, 'covers.json');
  await mkdir(directory, { recursive: true });
  const files = new Set(await readdir(directory));
  const records = new Map((await readJson(manifest, [])).map(record => [record.shortcode, record]));
  const attempted = new Map();
  const result = await discover(page, username, 'reel', async (items) => {
    const pending = [];
    for (const { shortcode, url, cover_url } of items) {
      if (!/^[\w-]+$/.test(shortcode)) continue;
      const file = `${shortcode}.jpg`;
      const previous = records.get(shortcode);
      const saved = files.has(file);
      records.set(shortcode, {
        shortcode, url, cover_url: saved ? previous?.cover_url || cover_url : cover_url || previous?.cover_url || null,
        cover_file: saved ? file : null
      });
      if (!saved && cover_url && attempted.get(shortcode) !== cover_url) {
        attempted.set(shortcode, cover_url);
        pending.push({ shortcode, file, cover_url });
      }
    }

    for (let offset = 0; offset < pending.length; offset += 5) {
      await Promise.all(pending.slice(offset, offset + 5).map(async ({ shortcode, file, cover_url }) => {
        const target = join(directory, file);
        const temporary = `${target}.${process.pid}.tmp`;
        try {
          await writeFile(temporary, await downloadCover(page, cover_url));
          await rename(temporary, target);
          files.add(file);
          records.get(shortcode).cover_file = file;
        } catch (error) {
          console.warn(`@${username} ${shortcode}: ${error.message}`);
          await rm(temporary, { force: true });
        }
      }));
    }
    await writeJson(manifest, [...records.values()]);
  }, { gridCovers: true });
  const covered = result.items.filter(({ shortcode }) => records.get(shortcode)?.cover_file).length;
  console.log(`@${username}: ${covered}/${result.items.length} reel covers saved.`);
  if (!result.complete) throw new Error(result.error);
  if (covered !== result.items.length) process.exitCode = 1;
}

let profiles;
try { profiles = await readProfileList(listPath); }
catch (error) {
  if (error.code !== 'ENOENT') throw error;
  throw new Error('Create profiles/bots-cover.md with one Instagram profile URL per line.');
}
if (!profiles.length) throw new Error('No Instagram profile URLs found in profiles/bots-cover.md.');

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
