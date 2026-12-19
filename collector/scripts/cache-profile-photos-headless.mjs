import { readOriginalProfilePicture } from '../src/profile-picture.mjs';
import { readdir, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { saveProfilePicture } from '../src/browser.mjs';

const repo = resolve(process.argv[2] || fileURLToPath(new URL('../..', import.meta.url)));
const profilesDir = join(repo, 'data', 'database', 'profiles');
const collectorDir = join(repo, 'collector', 'data');
const excludedStatuses = new Set(['Deleted or username changed', 'Excluded', 'Age restricted', 'False identification']);
const excludedAccountStatuses = new Set(['deleted', 'deleted_or_username_changed', 'age_restricted', 'false_identification']);
const excluded = (profile) => Boolean(profile.excluded_from_collection || profile.excluded_from_analysis ||
  profile.exclusion || profile.false_identification || excludedStatuses.has(profile.status) ||
  excludedAccountStatuses.has(profile.account_status));

const files = (await readdir(profilesDir)).filter(file => /^profile-.*\.json$/.test(file));
const profiles = (await Promise.all(files.map(async file => JSON.parse(await readFile(join(profilesDir, file), 'utf8')))))
  .filter(profile => !excluded(profile));
const pending = [];
for (const profile of profiles) {
  const destination = join(collectorDir, profile.username, 'profile.jpg');
  if (!await readOriginalProfilePicture(destination)) pending.push({ profile, destination });
}

const context = await chromium.launchPersistentContext(join(collectorDir, '.auth', 'browser'), {
  headless: true, viewport: { width: 1320, height: 950 }, locale: 'en-US', timezoneId: 'Asia/Kolkata'
});
const result = { already_present: profiles.length - pending.length, downloaded: [], unavailable: [], failed: [] };
try {
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  for (let index = 0; index < pending.length; index++) {
    const { profile, destination } = pending[index];
    let completed = false, lastError = null;
    for (let attempt = 1; attempt <= 2 && !completed; attempt++) {
      try {
        await page.goto(`https://www.instagram.com/${profile.username}/`, { waitUntil: 'domcontentloaded', timeout: 20000 });
        const body = await page.locator('body').innerText().catch(() => '');
        if (/sorry, this page isn't available|page may have been removed/i.test(body)) throw new Error('Instagram reports this page is unavailable.');
        if (/login|security checkpoint|try again later|too many requests|rate limit/i.test(body.slice(0, 5000))) throw new Error('Instagram showed a login, checkpoint, or rate-limit page.');
        await page.locator('main header img').first().waitFor({ state: 'visible', timeout: 8000 });
        if (!await saveProfilePicture(page, destination)) throw new Error('No original profile image was available.');
        result.downloaded.push(profile.username);
        completed = true;
      } catch (error) {
        lastError = error;
        if (attempt < 2) await page.waitForTimeout(1000);
      }
    }
    if (!completed) {
      const message = lastError?.message || 'Unknown error';
      (/(unavailable|login|security checkpoint|rate limit|429)/i.test(message) ? result.unavailable : result.failed).push({ username: profile.username, error: message });
    }
    console.log(`Processed ${index + 1}/${pending.length}: ${profile.username}`);
    await page.waitForTimeout(2500);
  }
} finally {
  await context.close();
}
console.log(JSON.stringify({
  total_non_excluded: profiles.length,
  already_present: result.already_present,
  downloaded: result.downloaded.length,
  unavailable: result.unavailable,
  failed: result.failed
}, null, 2));
