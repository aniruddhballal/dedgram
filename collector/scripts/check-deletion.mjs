import { appendFile, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { savedReelUrls } from '../src/saved-reel-urls.mjs';
import { inspectUnavailableReel } from '../src/reel-unavailability.mjs';
import { launch, captureItemOwner } from '../src/browser.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const workspace = resolve(root, '..');
const unavailablePath = join(workspace, 'profiles', 'unavailable bots.md');
const changedPath = join(workspace, 'profiles', 'username changed bots.md');
const unchangedPath = join(workspace, 'profiles', 'username unchanged bots.md');
const deletedPath = join(workspace, 'profiles', 'deleted bots.md');
const unsurePath = join(workspace, 'profiles', 'not sure id renamed or deleted bots.md');

const source = await readFile(unavailablePath, 'utf8');
const profileUrls = [...source.matchAll(/https?:\/\/(?:www\.)?instagram\.com\/([A-Za-z0-9._]{1,30})\/?/gi)]
  .map((match) => ({ username: match[1].toLowerCase(), url: `https://www.instagram.com/${match[1].toLowerCase()}/` }))
  .filter((entry, index, all) => all.findIndex((other) => other.username.toLowerCase() === entry.username.toLowerCase()) === index);

console.log(`Deletion check: ${profileUrls.length} profiles from ${unavailablePath}.`);
console.log(`Outputs: ${changedPath}, ${unchangedPath}, ${deletedPath}, and ${unsurePath}`);

const changed = [];
const unchanged = [];
const deleted = [];
const unsure = [];
const { context, page } = await launch(root, { headless: true });
try {
  await Promise.all([changedPath, unchangedPath, deletedPath, unsurePath].map(path => writeFile(path, '', 'utf8')));
  for (const profile of profileUrls) {
    const { records, warnings } = await savedReelUrls(root, profile.username);
    const reels = records.map(record => record.url);
    for (const warning of warnings) console.warn(`${profile.username}: saved-data warning: ${warning}`);
    for (const record of records) console.log(`${profile.username}: saved reel ${record.url} from ${record.source}`);
    if (reels.length < 2) {
      unsure.push(profile.url);
      await appendFile(unsurePath, `${profile.url}\n`, 'utf8');
      console.log(`${profile.username}: not sure (need two saved reel URLs; found ${reels.length})`);
      continue;
    }
    const owners = new Set();
    let originalOwnerReels = 0;
    let deletedEvidence = false;
    let unavailableReels = 0;
    const reasons = [];
    const recordUnavailable = (reel, evidence) => {
      unavailableReels++;
      if (evidence.destination_type === 'profile') deletedEvidence = true;
      console.log(`${profile.username}: ${reel} confirmed unavailable ${evidence.destination_type} panel at ${evidence.final_url}: ${evidence.message}`);
    };
    for (const reel of reels) {
      try {
        await page.goto(reel, { waitUntil: 'domcontentloaded', timeout: 45000 });
        await page.waitForTimeout(1200);
        const final = new URL(page.url());
        const onInstagram = ['www.instagram.com', 'instagram.com', 'm.instagram.com'].includes(final.hostname.toLowerCase());
        const oldProfile = onInstagram && final.pathname.replace(/^\/|\/$/g, '').toLowerCase() === profile.username.toLowerCase();
        if (oldProfile) {
          deletedEvidence = true;
          console.log(`${profile.username}: ${reel} redirected to old profile ${final.href}`);
          continue;
        }
        const unavailable = await inspectUnavailableReel(page, reel);
        if (unavailable) {
          recordUnavailable(reel, unavailable);
          continue;
        }
        if (onInstagram && /^\/(?:[A-Za-z0-9._]+\/)?reels?\/[\w-]+\/?$/i.test(final.pathname)) {
          const owner = await captureItemOwner(page, { url: reel, shortcode: new URL(reel).pathname.split('/')[2] }, { navigate: false });
          if (!/^[A-Za-z0-9._]{1,30}$/.test(owner.poster_username || '')) {
            reasons.push(`${reel}: no readable poster username`);
          } else {
            owners.add(owner.poster_username.toLowerCase());
            if (owner.poster_username.toLowerCase() === profile.username.toLowerCase()) originalOwnerReels++;
            console.log(`${profile.username}: ${reel} belongs to @${owner.poster_username}`);
          }
        } else reasons.push(`${reel}: unexpected destination ${final.href}`);
      } catch (error) {
        // An error panel can appear after the initial page render. Inspect the
        // current page without navigating again or inferring from error text.
        const unavailable = await inspectUnavailableReel(page, reel).catch(() => null);
        if (unavailable) {
          recordUnavailable(reel, unavailable);
        } else reasons.push(`${reel}: ${error.message}; final URL: ${page.url()}`);
      }
    }
    if (unavailableReels === reels.length) deletedEvidence = true;
    else if (unavailableReels && !deletedEvidence) reasons.push(`Only ${unavailableReels}/${reels.length} reels showed the confirmed unavailable panel.`);
    if (owners.size > 1) reasons.push(`Conflicting reel owners: ${[...owners].join(', ')}`);
    const newProfile = owners.size === 1 && !owners.has(profile.username) ? `https://www.instagram.com/${[...owners][0]}/` : null;
    const ownerUnchanged = originalOwnerReels === reels.length && !deletedEvidence;
    for (const reason of reasons) console.warn(`${profile.username}: ${reason}`);
    if (newProfile) {
      changed.push(`${profile.url}\n${newProfile}\n`);
      await appendFile(changedPath, `${profile.url}\n${newProfile}\n\n`, 'utf8');
    } else if (ownerUnchanged) {
      unchanged.push(profile.url);
      await appendFile(unchangedPath, `${profile.url}\n`, 'utf8');
    } else if (deletedEvidence && owners.size === 0) {
      deleted.push(profile.url);
      await appendFile(deletedPath, `${profile.url}\n`, 'utf8');
    } else {
      unsure.push(profile.url);
      await appendFile(unsurePath, `${profile.url}\n`, 'utf8');
    }
    console.log(`${profile.username}: ${newProfile ? 'username changed' : ownerUnchanged ? 'username unchanged' : deletedEvidence && owners.size === 0 ? 'deleted' : 'not sure (inconclusive reel evidence; see logged reasons)'}`);
  }
} finally { await context.close(); }

console.log(`Checked ${profileUrls.length} profiles: ${changed.length} username changed, ${unchanged.length} username unchanged, ${deleted.length} deleted, ${unsure.length} not sure.`);
