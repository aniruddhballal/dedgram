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
    await put('collector/src/saved-reel-urls.mjs', await readFile(new URL('../src/saved-reel-urls.mjs', import.meta.url), 'utf8'));
    await put('collector/src/browser.mjs', `
      import { readFileSync } from 'node:fs';
      export async function launch() {
        let current;
        return { context: { close: async () => {} }, page: {
          goto: async url => {
            if (url.includes('failing')) {
              for (const [file, text] of [['deleted bots.md', '/deleted/'], ['username changed bots.md', '/new_owner/'], ['not sure id renamed or deleted bots.md', '/unclear/']]) {
                if (!readFileSync(new URL('../../profiles/' + file, import.meta.url), 'utf8').includes(text)) throw new Error('Completed result was not yet saved');
              }
              throw new Error('Simulated browser failure');
            }
            current = url.includes('deleted') ? 'https://www.instagram.com/deleted/' : url;
          },
          waitForTimeout: async () => {}, url: () => current
        } };
      }
      export async function captureItemOwner(page, { shortcode }) {
        return { poster_username: shortcode.startsWith('renamed') ? 'new_owner' : 'unclear' };
      }
    `);
    await put('profiles/unavailable bots.md', ['missing', 'deleted', 'renamed', 'unclear', 'failing'].map(profile).join('\n'));
    for (const name of ['deleted', 'renamed', 'unclear', 'failing']) {
      await put(`collector/data/${name}/items.json`, JSON.stringify([1, 2].map(index => ({ kind: 'reel', url: `https://www.instagram.com/reel/${name}${index}/` }))));
    }
    const run = () => spawnSync(process.execPath, [join(workspace, 'collector/scripts/check-deletion.mjs')], { encoding: 'utf8' });
    const first = run();
    assert.equal(first.status, 0, first.stderr);
    assert.match(first.stderr, /Simulated browser failure/);
    const expected = {
      'deleted bots.md': `${profile('deleted')}\n`,
      'username changed bots.md': `${profile('renamed')}\n${profile('new_owner')}\n\n`,
      'not sure id renamed or deleted bots.md': `${profile('missing')}\n${profile('unclear')}\n${profile('failing')}\n`
    };
    for (const [file, text] of Object.entries(expected)) assert.equal(await readFile(join(workspace, 'profiles', file), 'utf8'), text);
    const second = run();
    assert.equal(second.status, 0, second.stderr);
    for (const [file, text] of Object.entries(expected)) assert.equal(await readFile(join(workspace, 'profiles', file), 'utf8'), text);
  } finally { await rm(workspace, { recursive: true, force: true }); }
});
