import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readProfileList } from '../src/store.mjs';
import { launch } from '../src/browser.mjs';
import { captureProfileUserId, collectUserIds } from '../src/profile-user-id.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const repo = resolve(root, '..');
const input = join(repo, 'profiles', 'batch.md');
const output = join(repo, 'data', 'database', 'instagram-user-ids.json');
const usernames = await readProfileList(input);
console.log(`User ID collection: ${usernames.length} profiles from ${input}`);
console.log(`Registry: ${output}`);
if (!usernames.length) {
  console.log('No profile URLs in batch.md; nothing to collect.');
} else {
  const { context, page } = await launch(root, { headless: true });
  try {
    const result = await collectUserIds({ usernames, output, capture: async username => {
      try { return await captureProfileUserId(page, username); }
      catch (error) {
        if (context.rateLimitError) { error.message = context.rateLimitError; error.stopBatch = true; }
        throw error;
      }
    } });
    console.log(`Saved ${result.collected} IDs, ${result.redirected} redirected profiles, ${result.failed} failures${result.stopped ? '; stopped early' : ''}.`);
    if (result.failed) process.exitCode = 1;
  } finally { await context.close(); }
}
