import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, stat, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync, spawnSync } from 'node:child_process';
import jpeg from 'jpeg-js';
import { digest, json, save, tree, putMedia } from '../lib/incremental.mjs';
import { buildInputs } from '../lib/build-context.mjs';
import { deploymentFlags, packageDeployment } from '../lib/deployment.mjs';
import { rankTextMatches } from '../lib/text-matches.mjs';
import { findReusedCovers } from '../lib/reused-covers.mjs';
import { linkedVercelProject } from '../lib/vercel-link.mjs';
import { writeOriginalProfilePicture } from '../../collector/src/profile-picture.mjs';

const image = value => jpeg.encode({ width: 24, height: 24, data: Buffer.alloc(24 * 24 * 4, value) }, 90).data;
const temporary = async fn => {
  const root = await mkdtemp(join(tmpdir(), 'dedgram-incremental-'));
  try { await fn(root); } finally { await rm(root, { recursive: true, force: true }); }
};

test('dry-run and preview remain safe when PowerShell/npm consumes the forwarded options', () => {
  assert.equal(deploymentFlags([], { npm_config_dry_run: 'true' }).dryRun, true);
  assert.equal(deploymentFlags(['--dry-run']).dryRun, true);
  assert.equal(deploymentFlags([], { npm_config_preview: 'true' }).preview, true);
  assert.equal(deploymentFlags(['--preview']).preview, true);
  assert.equal(deploymentFlags([], { npm_config_dry_run: 'false' }).dryRun, false);
  assert.equal(deploymentFlags(['--check']).checkOnly, true);
});

test('Vercel linking supports repository metadata and prefers a direct project link', () => temporary(async root => {
  const site = join(root, 'website');
  await save(join(root, '.vercel/repo.json'), { projects: [
    { id: 'prj_dedgram', orgId: 'team_one', name: 'dedgram', directory: '.' },
    { id: 'prj_unrelated', orgId: 'team_one', name: 'another', directory: 'another' }
  ] });
  assert.deepEqual(await linkedVercelProject(site), { projectId: 'prj_dedgram', orgId: 'team_one', projectName: 'dedgram', projectRoot: root });
  await save(join(site, '.vercel/project.json'), { projectId: 'prj_direct', orgId: 'team_two' });
  assert.deepEqual(await linkedVercelProject(site), { projectId: 'prj_direct', orgId: 'team_two', projectRoot: site });
}));

test('Vercel linking selects the closest repository project and rejects ambiguous links', () => temporary(async root => {
  const site = join(root, 'website');
  await save(join(root, '.vercel/repo.json'), { projects: [
    { id: 'prj_root', orgId: 'team_one', directory: '.' },
    { id: 'prj_site', orgId: 'team_one', directory: 'website' }
  ] });
  assert.equal((await linkedVercelProject(site)).projectId, 'prj_site');
  await save(join(root, '.vercel/repo.json'), { projects: [
    { id: 'prj_one', orgId: 'team_one', directory: 'website' },
    { id: 'prj_two', orgId: 'team_one', directory: 'website' }
  ] });
  await assert.rejects(linkedVercelProject(site), /Multiple Vercel projects/);
}));

test('replacing a shared representative preserves other reels, and equal bytes do no work', () => temporary(async root => {
  const media = join(root, 'media');
  await mkdir(media);
  await writeFile(join(media, 'a.jpg'), image(80));
  const aliases = { 'b.jpg': 'a.jpg', 'c.jpg': 'a.jpg' };
  assert.equal(await putMedia(media, 'b.jpg', image(80), aliases), false);
  assert.deepEqual(aliases, { 'b.jpg': 'a.jpg', 'c.jpg': 'a.jpg' });
  assert.equal(await putMedia(media, 'a.jpg', image(220), aliases), true);
  assert.equal(aliases['b.jpg'], aliases['c.jpg']);
  assert.ok((await readFile(join(media, aliases['b.jpg']))).equals(image(80)));
  assert.ok((await readFile(join(media, 'a.jpg'))).equals(image(220)));
  assert.deepEqual(await json(join(root, 'media-aliases.json')), aliases);
}));

test('cover reuse groups only identical bytes and ignores legacy visual matches', () => temporary(async media => {
  const exact = image(80);
  await writeFile(join(media, 'a.jpg'), exact);
  await writeFile(join(media, 'b.jpg'), exact);
  await writeFile(join(media, 'c.jpg'), image(82));
  await writeFile(join(media, 'd.jpg'), Buffer.concat([exact, Buffer.from('metadata variation')]));
  const reels = ['a', 'b', 'c', 'd', 'e'].map(shortcode => ({ shortcode, username: shortcode }));
  const result = await findReusedCovers(media, reels, {
    aliases: { 'e.jpg': 'a.jpg' },
    decisions: { records: { [digest(image(82))]: { matched: digest(exact), checked: 1 } } }
  });
  assert.equal(result.scanned, 5);
  assert.deepEqual(result.groups, [{ file: 'a.jpg', reels: 3, profiles: 3, usernames: ['a', 'b', 'e'] }]);
}));

test('cover grouping agrees with a fresh analysis after insertion and replacement', () => temporary(async media => {
  const reels = ['b', 'd', 'f'].map(shortcode => ({ shortcode, username: shortcode }));
  for (const [file, value] of [['b', 80], ['d', 82], ['f', 200]]) await writeFile(join(media, `${file}.jpg`), image(value));
  const decisions = {}, fingerprints = {};
  await findReusedCovers(media, reels, { decisions, fingerprints });
  await writeFile(join(media, 'a.jpg'), image(84));
  await writeFile(join(media, 'd.jpg'), image(210));
  reels.push({ shortcode: 'a', username: 'a' });
  assert.deepEqual(await findReusedCovers(media, reels, { decisions, fingerprints }), await findReusedCovers(media, reels));
}));

test('prebuilt packaging preserves exact output, removes obsolete files and rejects stale builds', () => temporary(async root => {
  await save(join(root, 'snapshot', 'index.json'), { profile_keys: [] });
  await save(join(root, 'dist', 'index.html'), 'reviewed');
  await save(join(root, 'dist', 'profiles', 'one', 'index.html'), 'profile');
  const key = (await buildInputs(root)).key;
  const files = await tree(join(root, 'dist'));
  await save(join(root, '.cache', 'build.json'), { key, outputKey: digest(JSON.stringify(files)) });
  const stage = await packageDeployment(root);
  assert.deepEqual(await tree(join(stage, 'static')), files);
  await writeFile(join(stage, 'static', 'obsolete.txt'), 'obsolete');
  await packageDeployment(root);
  assert.deepEqual(await tree(join(stage, 'static')), files);
  assert.equal((await json(join(stage, 'config.json'))).version, 3);
  await writeFile(join(root, 'dist', 'index.html'), 'unreviewed');
  await assert.rejects(packageDeployment(root), /stale/);
  await save(join(root, 'dist', 'index.html'), 'reviewed');
  await save(join(root, 'snapshot', 'index.json'), { profile_keys: ['new'] });
  await assert.rejects(packageDeployment(root), /stale/);
}));

test('sync skips unchanged profiles, processes a single update, and detects new collector history', () => temporary(async root => {
  const site = join(root, 'website');
  const script = fileURLToPath(new URL('../scripts/sync.mjs', import.meta.url));
  const sourceCode = await readFile(script, 'utf8');
  const names = ['excludedProfiles', 'retainedMetricProfiles'].flatMap(name => JSON.parse(sourceCode.match(new RegExp(`const ${name} = (\\[[\\s\\S]*?\\]);`))[1].replaceAll("'", '"')));
  for (const name of names) await save(join(root, 'data/database/profiles', `profile-${name}.json`), { username: name });
  await save(join(root, 'data/database/profiles/index.json'), { profile_keys: ['alpha', 'beta'] });
  for (const username of ['alpha', 'beta']) {
    const base = join(root, 'collector/data', username);
    await save(join(base, 'profile.json'), { username, url: `https://www.instagram.com/${username}/`, bio: 'before', fetched_at: '2026-12-01T00:00:00Z' });
    await save(join(base, 'discovery.json'), { reel: { items: [], complete: true } });
    await save(join(base, 'items.json'), []);
    await save(join(base, 'run.json'), { status: 'complete' });
    for (const file of ['profile.csv', 'items.csv', 'report.html']) await writeFile(join(base, file), 'saved');
  }
  await mkdir(join(site, 'snapshot'), { recursive: true });
  await mkdir(join(site, 'snapshot/media'), { recursive: true });
  const originalAvatar = image(70);
  await writeFile(join(site, 'snapshot/media/avatar-alpha.jpg'), originalAvatar);
  await writeFile(join(root, 'collector/data/alpha/profile.jpg'), image(190));
  const sync = () => execFileSync(process.execPath, [script, '--offline'], { env: { ...process.env, DEDGRAM_SITE: site }, encoding: 'utf8' });
  assert.match(sync(), /2 changed profiles; 0 unchanged/);
  assert.ok((await readFile(join(site, 'snapshot/media/avatar-alpha.jpg'))).equals(originalAvatar), 'An unverified collector capture must not replace the existing original');
  const beta = join(site, 'snapshot/beta/profile.json');
  const before = (await stat(beta)).mtimeMs;
  assert.match(sync(), /0 changed profiles; 2 unchanged/);
  await save(join(root, 'collector/data/alpha/profile.json'), { username: 'alpha', bio: 'after', fetched_at: '2026-12-02T00:00:00Z' });
  assert.match(sync(), /1 changed profiles; 1 unchanged/);
  assert.equal((await stat(beta)).mtimeMs, before);
  assert.equal((await json(join(site, 'snapshot/alpha/profile.json'))).bio, 'after');
  await save(join(root, 'collector/data/alpha/history/2026-12-01/profile.json'), { username: 'alpha', followers_count: { value: 42, raw: '42' }, fetched_at: '2026-12-01T00:00:00Z' });
  assert.match(sync(), /1 changed profiles; 1 unchanged/);
  assert.equal((await json(join(site, 'snapshot/alpha/profile.json'))).followers_count.value, 42);
  const refreshedOriginal = image(90);
  await writeOriginalProfilePicture(join(root, 'collector/data/alpha/profile.jpg'), refreshedOriginal);
  assert.match(sync(), /1 changed profiles; 1 unchanged/);
  assert.ok((await readFile(join(site, 'snapshot/media/avatar-alpha.jpg'))).equals(refreshedOriginal));
  assert.match(sync(), /0 changed profiles; 2 unchanged/);
}));

test('incremental text graphs match fresh rankings after edits, deletions and count changes', () => {
  const cache = {};
  const original = ['hello world', 'hello worlds', 'hello world', 'different text', '', 'another caption'];
  assert.deepEqual(rankTextMatches(original, { cache }), rankTextMatches(original));
  const updated = ['hello worlds', 'hello worlds', 'hello world!', 'different texts', 'different texts', 'another caption'];
  assert.deepEqual(rankTextMatches(updated, { cache }), rankTextMatches(updated));
  assert.deepEqual(rankTextMatches(updated.slice(2), { cache }), rankTextMatches(updated.slice(2)));
  assert.deepEqual(rankTextMatches(updated, { cache, threshold: 0.6 }), rankTextMatches(updated, { threshold: 0.6 }));
});

test('Git build filter skips unrelated changes and permits relevant or unverifiable changes', () => temporary(async root => {
  const script = fileURLToPath(new URL('../scripts/ignore-build.mjs', import.meta.url));
  const git = args => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  const commit = () => {
    git(['add', '.']);
    git(['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'fixture']);
    return git(['rev-parse', 'HEAD']);
  };
  git(['init', '-q']);
  await writeFile(join(root, 'README.md'), 'one');
  const first = commit();
  await writeFile(join(root, 'README.md'), 'two');
  commit();
  const check = (base, enabled = '1') => spawnSync(process.execPath, [script], { cwd: root, env: { ...process.env, DEDGRAM_GIT_BUILD: enabled, VERCEL_GIT_PREVIOUS_SHA: base }, encoding: 'utf8' }).status;
  assert.equal(check(first), 0);
  await save(join(root, 'website/snapshot/index.json'), { profile_keys: [] });
  commit();
  assert.equal(check(first), 1);
  assert.equal(check('missing-commit'), 1);
  assert.equal(check(first, '0'), 0);
}));

test('prebuilt output is packaged in the repository-linked project root', () => temporary(async root => {
  const site = join(root, 'website');
  await save(join(site, 'snapshot/index.json'), { profile_keys: [] });
  await save(join(site, 'dist/index.html'), 'reviewed');
  const key = (await buildInputs(site)).key;
  const files = await tree(join(site, 'dist'));
  await save(join(site, '.cache/build.json'), { key, outputKey: digest(JSON.stringify(files)) });
  const stage = await packageDeployment(site, { projectRoot: root });
  assert.equal(stage, join(root, '.vercel/output'));
  assert.deepEqual(await tree(join(stage, 'static')), files);
}));
