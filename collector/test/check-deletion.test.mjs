import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';

test('deletion check saves each category immediately, continues after browser errors, and resets on rerun', async () => {
  const workspace = await mkdtemp(join(tmpdir(), 'dedgram-deletion-'));
  const put = async (name, text) => {
    const path = join(workspace, name);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, text);
  };
  const profile = username => `https://www.instagram.com/${username}/`;
  try {
    const source = await readFile(new URL('../scripts/check-deletion.mjs', import.meta.url), 'utf8');
    await put('collector/scripts/check-deletion.mjs', source);
    await put('collector/src/reel-unavailability.mjs', await readFile(new URL('../src/reel-unavailability.mjs', import.meta.url), 'utf8'));
    await put('collector/src/saved-reel-urls.mjs', await readFile(new URL('../src/saved-reel-urls.mjs', import.meta.url), 'utf8'));
    await put('collector/src/browser.mjs', `
      import { readFileSync } from 'node:fs';
      export async function launch() {
        let current, latePanel = false;
        return { context: { close: async () => {} }, page: {
          goto: async url => {
            latePanel = false;
            if (url.includes('failing')) {
              for (const [file, text] of [['deleted bots.md', '/deleted/'], ['username changed bots.md', '/new_owner/'], ['not sure id renamed or deleted bots.md', '/missing/'], ['username unchanged bots.md', '/unclear/']]) {
                if (!readFileSync(new URL('../../profiles/' + file, import.meta.url), 'utf8').includes(text)) throw new Error('Completed result was not yet saved');
              }
              throw new Error('Simulated browser failure');
            }
            current = url.includes('deleted') ? 'https://www.instagram.com/deleted/' : url;
            if (url.includes('/reel/redirected') || url.includes('/reel/mixed1')) current = 'https://www.instagram.com/rokymental.1114/';
            if (url.includes('/reel/placeholder')) current = 'https://www.instagram.com/__deleted__example/';
            if (url.includes('/reel/readable_redirect')) current = 'https://www.instagram.com/active.new/';
            if (url.includes('/reel/renamed')) current = url.replace('/reel/', '/reels/');
            if (url.includes('/reel/login')) current = 'https://www.instagram.com/accounts/login/';
          },
          waitForTimeout: async () => {}, url: () => current,
          showUnavailable: () => { latePanel = true; },
          evaluate: async () => ({
            final_url: current,
            main_text: current.includes('/gone') || current.includes('/partial1') || current.includes('/rokymental.1114/') || current.includes('/__deleted__example/') || current.includes('/mixed2') || current.includes('/alive_partial2') || current.includes('/accounts/login/') || latePanel ? "Sorry, this page isn't available. The link you followed may be broken, or the page may have been removed. Go back to Instagram." : 'Readable reel',
            home_recovery_link: true, has_video: false, has_video_metadata: false
          })
        } };
      }
      export async function captureItemOwner(page, { shortcode }, options) {
        if (options?.navigate !== false) throw new Error('Unexpected second navigation');
        if (shortcode.startsWith('latepanel')) {
          page.showUnavailable();
          throw new Error('Instagram reports this page is unavailable.');
        }
        if (shortcode === 'one_owner2') throw new Error('Simulated owner extraction failure');
        if (shortcode === 'mixed_owners2') return { poster_username: 'different_owner' };
        if (shortcode.startsWith('false_message')) throw new Error('Instagram reports this page is unavailable.');
        return { poster_username: shortcode.startsWith('renamed') ? 'new_owner' : shortcode.replace(/[0-9]+$/, '') };
      }
    `);
    await put('profiles/unavailable bots.md', ['missing', 'deleted', 'renamed', 'unclear', 'gone', 'latepanel', 'partial', 'false_message', 'redirected', 'placeholder', 'mixed', 'readable_redirect', 'login', 'mixed_owners', 'one_owner', 'alive_partial', 'failing'].map(profile).join('\n'));
    for (const name of ['deleted', 'renamed', 'unclear', 'gone', 'latepanel', 'partial', 'false_message', 'redirected', 'placeholder', 'mixed', 'readable_redirect', 'login', 'mixed_owners', 'one_owner', 'alive_partial', 'failing']) {
      await put(`collector/data/${name}/items.json`, JSON.stringify([1, 2].map(index => ({ kind: 'reel', url: `https://www.instagram.com/reel/${name}${index}/` }))));
    }
    const run = () => spawnSync(process.execPath, [join(workspace, 'collector/scripts/check-deletion.mjs')], { encoding: 'utf8' });
    const first = run();
    assert.equal(first.status, 0, first.stderr);
    assert.match(first.stderr, /Simulated browser failure/);
    assert.match(first.stderr, /Conflicting reel owners: mixed_owners, different_owner/);
    assert.match(first.stdout, /1 username unchanged/);
    const expected = {
      'deleted bots.md': `${profile('deleted')}\n${profile('gone')}\n${profile('latepanel')}\n${profile('redirected')}\n${profile('placeholder')}\n${profile('mixed')}\n`,
      'username unchanged bots.md': `${profile('unclear')}\n`,
      'username changed bots.md': `${profile('renamed')}\n${profile('new_owner')}\n\n`,
      'not sure id renamed or deleted bots.md': `${profile('missing')}\n${profile('partial')}\n${profile('false_message')}\n${profile('readable_redirect')}\n${profile('login')}\n${profile('mixed_owners')}\n${profile('one_owner')}\n${profile('alive_partial')}\n${profile('failing')}\n`
    };
    for (const [file, text] of Object.entries(expected)) assert.equal(await readFile(join(workspace, 'profiles', file), 'utf8'), text);
    const second = run();
    assert.equal(second.status, 0, second.stderr);
    for (const [file, text] of Object.entries(expected)) assert.equal(await readFile(join(workspace, 'profiles', file), 'utf8'), text);
  } finally { await rm(workspace, { recursive: true, force: true }); }
});
