import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { readJson, writeJson } from '../src/store.mjs';
import { extractProfileUserId, captureProfileUserId, collectUserIds } from '../src/profile-user-id.mjs';

const url = username => `https://www.instagram.com/${username}/`;
const meta = username => `<meta property="og:url" content="${url(username)}"><meta property="og:title" content="Example (@${username}) • Instagram">`;
const identity = (username, id) => ({ observed_username: username, instagram_user_id: id, final_url: url(username), evidence: [{ source: 'fixture', value: id }] });
const temporary = async fn => {
  const directory = await mkdtemp(join(tmpdir(), 'dedgram-user-ids-'));
  try { await fn(join(directory, 'registry.json')); }
  finally { await rm(directory, { recursive: true, force: true }); }
};

test('extracts the verified profile-page ID format, including escaped embedded JSON', () => {
  const logging = { page_logging: { name: 'profilePage', params: { page_id: 'profilePage_7557334853', profile_id: '7557334853', sub_path: 'posts' } } };
  for (const script of [JSON.stringify(logging), JSON.stringify({ payload: JSON.stringify(logging) })]) {
    const result = extractProfileUserId({ html: meta('beznaq') + `<script type="application/json">${script}</script>`, finalUrl: url('beznaq') });
    assert.equal(result.instagram_user_id, '7557334853');
    assert.equal(result.observed_username, 'beznaq');
    assert.ok(result.evidence.some(item => item.source === 'page_logging.params.profile_id'));
  }
  const result = extractProfileUserId({ html: meta('example') + '<script>{"page_logging":{"name":"profilePage","params":{"profile_id":"12345"}}}</script>', finalUrl: url('example') });
  assert.equal(result.instagram_user_id, '12345');
});

test('ignores viewer and media IDs and preserves large account IDs as strings', () => {
  const script = '{"viewer":{"username":"someone_else","id":"111"},"media":{"username":"example","shortcode":"POST","id":"222"},"user":{"username":"example","pk":12345678901234567890}}';
  const result = extractProfileUserId({ html: meta('example') + `<script type="application/json">${script}</script>`, finalUrl: url('example') });
  assert.equal(result.instagram_user_id, '12345678901234567890');
});

test('refuses mismatched metadata, conflicting IDs, login pages, and unbound numeric IDs', () => {
  const logging = '<script>{"page_logging":{"name":"profilePage","params":{"profile_id":"123","page_id":"profilePage_456"}}}</script>';
  assert.throws(() => extractProfileUserId({ html: meta('example') + logging, finalUrl: url('example') }), /Conflicting/);
  assert.throws(() => extractProfileUserId({ html: meta('other') + logging, finalUrl: url('example') }), /disagrees/);
  assert.throws(() => extractProfileUserId({ html: logging, finalUrl: url('example') }), /metadata/);
  assert.throws(() => extractProfileUserId({ html: meta('example'), finalUrl: url('example') }), /No numeric account ID/);
  assert.throws(() => extractProfileUserId({ html: meta('example'), finalUrl: 'https://www.instagram.com/accounts/login/' }), /did not land/);
});

test('writes each success and failure before processing the next profile and preserves known IDs on failure', () => temporary(async output => {
  const logs = [];
  await collectUserIds({ usernames: ['one', 'two', 'three'], output, log: message => logs.push(message), capture: async username => {
    if (username === 'two') {
      assert.equal((await readJson(output)).profiles.one.instagram_user_id, '101');
      assert.equal(logs.length, 1);
      throw new Error('No readable ID');
    }
    if (username === 'three') {
      const saved = await readJson(output);
      assert.equal(saved.attempts.two.status, 'failed');
      assert.equal(saved.attempts.two.error, 'No readable ID');
      assert.equal(logs.length, 2);
    }
    return identity(username, username === 'one' ? '101' : '303');
  } });
  await collectUserIds({ usernames: ['one'], output, log: () => {}, capture: async () => { throw new Error('Unavailable now'); } });
  const saved = await readJson(output);
  assert.equal(saved.profiles.one.instagram_user_id, '101');
  assert.equal(saved.profiles.three.instagram_user_id, '303');
  assert.equal(saved.attempts.one.status, 'failed');
}));

test('retains earlier ID observations, avoids duplicate history, and records redirects under the observed username', () => temporary(async output => {
  let clock = 0;
  const now = () => new Date(1700000000000 + clock++ * 1000).toISOString();
  for (const id of ['101', '101', '202']) {
    await collectUserIds({ usernames: ['original'], output, now, log: () => {}, capture: async () => identity('original', id) });
  }
  let saved = await readJson(output);
  assert.deepEqual(saved.profiles.original.observations.map(row => row.instagram_user_id), ['101', '202']);
  const result = await collectUserIds({ usernames: ['original'], output, now, log: () => {}, capture: async () => identity('different', '909') });
  saved = await readJson(output);
  assert.equal(result.redirected, 1);
  assert.equal(saved.profiles.original.instagram_user_id, '202');
  assert.equal(saved.profiles.different.instagram_user_id, '909');
  assert.equal(saved.attempts.original.observed_username, 'different');
}));

test('saves a blocking failure and stops before making another request', () => temporary(async output => {
  const called = [];
  const result = await collectUserIds({ usernames: ['one', 'two'], output, log: () => {}, capture: async username => {
    called.push(username);
    throw Object.assign(new Error('HTTP 429'), { stopBatch: true });
  } });
  assert.deepEqual(called, ['one']);
  assert.equal(result.stopped, true);
  assert.equal((await readJson(output)).attempts.one.error, 'HTTP 429');
}));

test('rejects an unexpected existing registry rather than overwriting it', () => temporary(async output => {
  await writeJson(output, { unrelated: true });
  const before = await readFile(output, 'utf8');
  await assert.rejects(collectUserIds({ usernames: ['one'], output, capture: async () => identity('one', '101') }), /registry format/);
  assert.equal(await readFile(output, 'utf8'), before);
}));

test('browser capture uses only a supplied fake page and reports rate limits without extracting an ID', async () => {
  const page = { goto: async () => ({ status: () => 429 }) };
  await assert.rejects(captureProfileUserId(page, 'example'), error => error.stopBatch && /429/.test(error.message));
});
