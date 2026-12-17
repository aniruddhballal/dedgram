import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { validatePhoneProfile, mergePhoneProfile, mergePhoneReel, planPhoneMerge, verifiedPhoneEnd } from '../src/android-data-import.mjs';
import { importAndroidData } from '../scripts/import-android-data.mjs';
import { importAppData } from '../scripts/app-data.mjs';
import { writeJson } from '../src/store.mjs';

const at = '2026-11-30T07:00:00.000Z', epoch = String(Date.parse(at));
function fixture() {
  const profile = { username: 'owner', normalized_username: 'owner', first_seen_at: epoch,
    capture_status: 'complete', fetched_at: at, capture_finished_at: at, bio: 'Full bio', profile_header_text: 'owner\n1 posts\n2 followers\n3 following',
    posts_count: { value: 1, raw: '1', approximate: false }, followers_count: { value: 2, raw: '2', approximate: false },
    following_count: { value: 3, raw: '3', approximate: false }, former_usernames_count: 1,
    complete_analysis: { scan_complete: false, status: 'running', captured_count: 0, total_reels: null, updated_at_epoch_ms: Number(epoch) } };
  const capture = { account: 'owner', shortcode: 'CODE', url: 'https://www.instagram.com/reel/CODE/', captured_at: epoch,
    identity_source: 'instagram_copy_link_verified_reel', caption_expanded: true, caption: { value: 'Caption', error: null },
    date_posted: { value: '29 November', error: null }, publication_observation: { raw_text: '29 November', observed_at_epoch_ms: Number(epoch), timezone: 'Asia/Kolkata', source: 'instagram_android_expanded_caption_footer' },
    ...Object.fromEntries(['likes', 'comments', 'views_or_plays', 'reposts', 'shares', 'saves'].map(key => [key, { value: 0, error: null }])) };
  return { profile, entries: [{ url: capture.url, expected_account: 'owner', captured_at: epoch, status: 'collected', capture }], username: 'owner' };
}
const empty = () => ({ profile: null, discovery: {}, items: [], run: {} });
test('Desktop reel imports preserve profiles, archive exact exports, update mirrors and are repeatable', async t => {
  const root = await mkdtemp(join(tmpdir(), 'dedgram-app-data-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const repo = join(root, 'repo'), source = join(root, 'Desktop'), f = fixture();
  const profile = { username: 'owner', url: 'https://www.instagram.com/owner/',
    fetched_at: at, posts_count: { value: 1, raw: '1', approximate: false }, bio: 'Keep desktop bio',
    followers_count: { value: 2 }, following_count: { value: 3 }, raw: { header_text: 'owner\n1 posts' } };
  await writeJson(join(repo, 'data/dedgram-catalog.json'), { profiles: [{ username: 'owner', normalized_username: 'owner' }] });
  await writeJson(join(repo, 'data/database/profiles/index.json'), { profile_keys: ['owner'] });
  await writeJson(join(repo, 'collector/data/owner/profile.json'), profile);
  await writeJson(join(repo, 'collector/data/owner/discovery.json'), { reel: { complete: true,
    items: [{ shortcode: 'CODE', url: f.entries[0].url }] } });
  await writeJson(join(source, 'reels-owner.json'), { version: 4, reels: f.entries });
  await writeJson(join(source, 'unrelated.json'), { leave: 'alone' });
  const original = await readFile(join(source, 'reels-owner.json'), 'utf8');
  const preview = await importAppData({ repo, source, apply: false });
  assert.equal(preview.new_reel_captures, 1);
  await assert.rejects(readFile(join(repo, 'collector/data/owner/items.json')), { code: 'ENOENT' });
  const result = await importAppData({ repo, source });
  assert.deepEqual(result.files, ['reels-owner.json']);
  assert.equal(result.new_reel_captures, 1);
  assert.deepEqual(JSON.parse(await readFile(join(repo, 'collector/data/owner/profile.json'))), profile);
  const run = JSON.parse(await readFile(join(repo, 'collector/data/owner/run.json')));
  assert.equal(run.status, 'complete');
  assert.equal(run.android_summary.scan_complete, false); // No phone end-of-grid evidence was supplied.
  const mirror = JSON.parse(await readFile(join(repo, 'data/database/content/reels/profile-owner.json')));
  assert.equal(mirror.records[0].likes_count, 0);
  assert.equal(await readFile(join(repo, result.manifest, '../phone/reels/reels-owner.json'), 'utf8'), original);
  assert.equal(await readFile(join(source, 'reels-owner.json'), 'utf8'), original);
  const second = await importAppData({ repo, source });
  assert.equal(second.manifest, undefined);
  assert.deepEqual(second.changed_collector_profiles, []);
  assert.equal(second.changed_reel_mirrors, 0);
  // An older Desktop export cannot replace newer saved observations.
  f.entries[0].capture.captured_at = String(Number(epoch) - 1000);
  f.entries[0].captured_at = f.entries[0].capture.captured_at;
  f.entries[0].capture.likes.value = 99;
  await writeJson(join(source, 'reels-owner.json'), { version: 4, reels: f.entries });
  const older = await importAppData({ repo, source });
  assert.deepEqual(older.changed_collector_profiles, []);
});

test('Desktop imports validate every export before writing any account', async t => {
  const root = await mkdtemp(join(tmpdir(), 'dedgram-app-invalid-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const repo = join(root, 'repo'), source = join(root, 'Desktop'), f = fixture();
  await writeJson(join(repo, 'collector/data/owner/profile.json'), { username: 'owner' });
  await writeJson(join(source, 'reels-owner.json'), { version: 4, reels: f.entries });
  await writeJson(join(source, 'reels-zunknown.json'), { version: 4, reels: [] });
  await assert.rejects(importAppData({ repo, source }), /Collect profile details for @zunknown/);
  await assert.rejects(readFile(join(repo, 'collector/data/owner/items.json')), { code: 'ENOENT' });
  f.entries[0].capture.account = 'someone_else';
  await writeJson(join(source, 'reels-owner.json'), { version: 4, reels: f.entries });
  await assert.rejects(importAppData({ repo, source }), /Unverified capture identity/);
});

test('Desktop imports with no matching exports make no changes', async t => {
  const source = await mkdtemp(join(tmpdir(), 'dedgram-app-empty-'));
  t.after(() => rm(source, { recursive: true, force: true }));
  await writeJson(join(source, 'unrelated.json'), {});
  const result = await importAppData({ source, repo: join(source, 'missing-repo') });
  assert.deepEqual(result.files, []);
  assert.match(result.message, /Nothing changed/);
});
test('imports a previously unknown reel while preserving zero counts and yearless date evidence', () => {
  const f = fixture(), plan = planPhoneMerge(f, empty(), at);
  assert.equal(plan.newCaptures, 1); assert.equal(plan.items[0].likes.value, 0);
  assert.equal(plan.items[0].date, undefined); assert.equal(plan.items[0].publication_observation.raw_text, '29 November');
  assert.equal(plan.discovery.reel.complete, false); assert.equal(plan.run.status, 'partial');
  assert.equal(plan.run.progress.total, null); assert.equal(plan.summary.saved_reels, 1);
  assert.equal(plan.summary.native_checkpoint_count, 0);
  assert.equal(plan.profile.former_usernames_count.value, 1);
});
test('scan completion requires actual matching URLs, positions and total, not checkpoint status', () => {
  const f = fixture();
  f.profile.complete_analysis = { scan_complete: true, total_reels: 1, captured_shortcodes: ['CODE'], visited_positions: [0] };
  assert(verifiedPhoneEnd(f.profile, f.entries));
  assert.equal(planPhoneMerge(f, empty(), at).run.status, 'complete');
  f.profile.complete_analysis.captured_shortcodes = ['WRONG'];
  assert(!verifiedPhoneEnd(f.profile, f.entries));
});
test('partial secondary metrics remain partial even when collector core metrics are present', () => {
  const f = fixture(); f.entries[0].status = 'partial';
  f.entries[0].capture.reposts = { value: null, error: 'Repost control unreadable' };
  const item = mergePhoneReel(null, f.entries[0], 'owner', at);
  assert.equal(item.status, 'partial'); assert.equal(item.android_capture_complete, false);
  assert(item.missing.includes('reshares')); assert.equal(item.missing_reasons.reshares, 'Repost control unreadable');
});
test('older phone data cannot overwrite newer profile or reel observations', () => {
  const f = fixture(), newer = '2026-12-01T00:00:00.000Z';
  const previous = { username: 'owner', url: 'https://www.instagram.com/owner/', fetched_at: newer, bio: 'Newer bio' };
  assert.equal(mergePhoneProfile(previous, f.profile).bio, 'Newer bio');
  const reel = { shortcode: 'CODE', url: f.entries[0].url, fetched_at: newer, likes: { value: 99 } };
  assert.equal(mergePhoneReel(reel, f.entries[0], 'owner', at), reel);
});
test('rejects directory traversal identities before creating profile paths', () => {
  for (const username of ['.', '..', '../owner']) assert.throws(() => validatePhoneProfile(username,
    { profile: { username, normalized_username: username } }, { reels: [] }));
});
test('rejects account, URL and checkpoint mismatches', () => {
  for (const mutate of [f => f.entries[0].capture.account = 'other', f => f.entries[0].captured_at = '1',
    f => f.entries.push(structuredClone(f.entries[0])), f => f.entries[0].capture.shortcode = 'WRONG']) {
    const f = fixture(); mutate(f);
    assert.throws(() => validatePhoneProfile('owner', { profile: f.profile }, { reels: f.entries }));
  }
});
test('apply archives sources, updates both stores and indexes, and reimport is a no-op', async t => {
  const root = await mkdtemp(join(tmpdir(), 'dedgram-import-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const repo = join(root, 'repo'), source = join(root, 'phone'), f = fixture();
  await writeJson(join(repo, 'data/dedgram-catalog.json'), { version: 1, profiles: [] });
  await writeJson(join(repo, 'data/database/profiles/index.json'), { profile_keys: [] });
  await writeJson(join(source, 'profiles/profile-owner.json'), { version: 4, profile: f.profile });
  await writeJson(join(source, 'reels/reels-owner.json'), { version: 4, reels: f.entries });
  const preview = await importAndroidData({ repo, source });
  assert.deepEqual(preview.new_profiles, ['owner']);
  await assert.rejects(readdir(join(repo, 'collector/data')), { code: 'ENOENT' });
  const result = await importAndroidData({ repo, source, apply: true });
  assert.equal(result.new_reel_captures, 1);
  assert.deepEqual(JSON.parse(await readFile(join(repo, 'data/database/profiles/index.json'))).profile_keys, ['owner']);
  const items = JSON.parse(await readFile(join(repo, 'collector/data/owner/items.json')));
  assert.equal(items.length, 1); assert.deepEqual(items[0].raw.android_capture, f.entries[0].capture);
  const mirror = JSON.parse(await readFile(join(repo, 'data/database/content/reels/profile-owner.json')));
  assert.equal(mirror.records[0].likes_count, 0);
  const archive = join(repo, result.manifest, '../phone/profiles/profile-owner.json');
  assert.deepEqual(JSON.parse(await readFile(archive)), { version: 4, profile: f.profile });
  const second = await importAndroidData({ repo, source, apply: true });
  assert.deepEqual(second.changed_collector_profiles, []);
  assert.equal(second.new_reel_captures, 0); assert.equal(second.changed_profile_mirrors, 0);
  assert.equal(second.changed_reel_mirrors, 0); assert.equal(second.catalog_changed, false);
  assert.equal(second.manifest, undefined);
});
test('invalid later profile fails before any earlier profile data is written', async t => {
  const root = await mkdtemp(join(tmpdir(), 'dedgram-import-invalid-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const repo = join(root, 'repo'), source = join(root, 'phone'), f = fixture();
  await writeJson(join(repo, 'data/dedgram-catalog.json'), { profiles: [] });
  await writeJson(join(repo, 'data/database/profiles/index.json'), { profile_keys: [] });
  await writeJson(join(source, 'profiles/profile-owner.json'), { profile: f.profile });
  await writeJson(join(source, 'reels/reels-owner.json'), { reels: f.entries });
  await writeJson(join(source, 'profiles/profile-wrong.json'), { profile: { ...f.profile, username: 'wrong', normalized_username: 'wrong' } });
  await writeJson(join(source, 'reels/reels-wrong.json'), { reels: f.entries });
  await assert.rejects(importAndroidData({ repo, source, apply: true }));
  await assert.rejects(readdir(join(repo, 'collector/data')), { code: 'ENOENT' });
  assert.deepEqual(JSON.parse(await readFile(join(repo, 'data/dedgram-catalog.json'))).profiles, []);
});

test('verified URL with failed caption preserves raw partial data without promoting panel text or metrics', () => {
  const f = fixture(), capture = f.entries[0].capture;
  f.entries[0].status = 'partial';
  capture.caption_expanded = false;
  capture.caption = { value: 'Create a reel', error: 'Expanded caption could not be verified as complete.' };
  capture.url_observation = { source: 'instagram_android_share_copy_link',
    verification: 'matching_reel_before_and_after_copy', copied_at_epoch_ms: Number(epoch), verified_at_epoch_ms: Number(epoch) + 1000 };
  const previous = { kind: 'reel', shortcode: 'CODE', url: capture.url, caption: 'Earlier valid caption',
    likes: { value: 12 }, fetched_at: '2026-11-29T07:00:00.000Z' };
  const merged = mergePhoneReel(previous, f.entries[0], 'owner', at);
  assert.equal(merged.status, 'partial');
  assert.equal(merged.caption, 'Earlier valid caption');
  assert.equal(merged.likes.value, 12);
  assert.equal(merged.fetched_at, previous.fetched_at);
  assert.deepEqual(merged.raw.android_capture, capture);
  assert.ok(merged.missing.includes('caption'));
  assert.equal(merged.android_capture_complete, false);
  assert.deepEqual(mergePhoneReel(merged, f.entries[0], 'owner', at), merged);
  const fresh = mergePhoneReel(undefined, f.entries[0], 'owner', at);
  assert.equal(fresh.caption, undefined);
  assert.equal(fresh.likes, undefined);
  delete capture.url_observation;
  assert.throws(() => mergePhoneReel(undefined, f.entries[0], 'owner', at), /lacks verified URL evidence/);
});
