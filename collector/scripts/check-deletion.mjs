import { appendFile, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, captureItemOwner } from '../src/browser.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const workspace = resolve(root, '..');
const unavailablePath = join(workspace, 'profiles', 'unavailable bots.md');
const changedPath = join(workspace, 'profiles', 'username changed bots.md');
const deletedPath = join(workspace, 'profiles', 'deleted bots.md');
const unsurePath = join(workspace, 'profiles', 'not sure id renamed or deleted bots.md');

const source = await readFile(unavailablePath, 'utf8');
const profileUrls = [...source.matchAll(/https?:\/\/www\.instagram\.com\/([A-Za-z0-9._]{1,30})\/?/gi)]
  .map((match) => ({ username: match[1], url: `https://www.instagram.com/${match[1]}/` }))
  .filter((entry, index, all) => all.findIndex((other) => other.username.toLowerCase() === entry.username.toLowerCase()) === index);

console.log(`Deletion check: ${profileUrls.length} profiles from ${unavailablePath}.`);
console.log(`Outputs: ${changedPath}, ${deletedPath}, and ${unsurePath}`);

function reelsFor(username) {
  const itemsPath = join(root, 'data', username, 'items.json');
  if (!existsSync(itemsPath)) return [];
  return readFile(itemsPath, 'utf8').then((text) => {
    const items = JSON.parse(text);
    return items.filter((item) => item.kind === 'reel' && /^https:\/\/www\.instagram\.com\/reel\//i.test(item.url))
      .slice(0, 2).map((item) => item.url);
  });
}

const changed = [];
const deleted = [];
const unsure = [];
const { context, page } = await launch(root, { headless: true });
try {
  await Promise.all([changedPath, deletedPath, unsurePath].map(path => writeFile(path, '', 'utf8')));
  for (const profile of profileUrls) {
    const reels = await reelsFor(profile.username);
    if (reels.length < 2) {
      unsure.push(profile.url);
      await appendFile(unsurePath, `${profile.url}\n`, 'utf8');
      console.log(`${profile.username}: not sure (need two saved reel URLs; found ${reels.length})`);
      continue;
    }
    let newProfile = null;
    let deletedEvidence = false;
    for (const reel of reels) {
      await page.goto(reel, { waitUntil: 'domcontentloaded', timeout: 45000 });
      await page.waitForTimeout(1200);
      const finalUrl = page.url();
      const pathname = new URL(finalUrl).pathname;
      const oldProfile = new RegExp(`^/${profile.username}/?$`, 'i').test(pathname);
      if (oldProfile) { deletedEvidence = true; continue; }
      if (/\/reels?\/[\w-]+\/?$/i.test(pathname)) {
        try {
          const owner = await captureItemOwner(page, { url: reel, shortcode: reel.match(/\/reel\/([^/]+)/i)?.[1] });
          if (owner.poster_username && owner.poster_username.toLowerCase() !== profile.username.toLowerCase()) {
            newProfile = `https://www.instagram.com/${owner.poster_username}/`;
          }
        } catch {}
      }
    }
    if (newProfile) {
      changed.push(`${profile.url}\n${newProfile}\n`);
      await appendFile(changedPath, `${profile.url}\n${newProfile}\n\n`, 'utf8');
    } else if (deletedEvidence) {
      deleted.push(profile.url);
      await appendFile(deletedPath, `${profile.url}\n`, 'utf8');
    } else {
      unsure.push(profile.url);
      await appendFile(unsurePath, `${profile.url}\n`, 'utf8');
    }
    console.log(`${profile.username}: ${newProfile ? 'username changed' : deletedEvidence ? 'deleted' : 'not sure (inconclusive reel evidence)'}`);
  }
} finally { await context.close(); }

console.log(`Checked ${profileUrls.length} profiles: ${changed.length} username changed, ${deleted.length} deleted, ${unsure.length} not sure.`);
