import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { mkdir, readdir, rename, rm, readFile, writeFile } from 'node:fs/promises';
import { paths, readJson, readProfileList, writeJson } from './store.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const repo = join(root, '..');
const jobPath = join(root, '.auth', 'profile-batch.json');
const batchPath = join(repo, 'profiles', 'batch.md');
const botsPath = join(repo, 'profiles', 'bots.md');

async function moveCompletedProfileToBots(username) {
  const batch = await readFile(batchPath, 'utf8');
  const bots = await readFile(botsPath, 'utf8');
  const escaped = username.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const profilePattern = new RegExp(`^https://(?:www\\.)?instagram\\.com/${escaped}/?\\s*$`, 'i');
  const remaining = batch.split(/\r?\n/).filter(line => !profilePattern.test(line)).join('\n');
  const botProfiles = new Set([...bots.split(/\r?\n/)].flatMap(line => {
    const match = line.trim().match(/^https:\/\/(?:www\.)?instagram\.com\/([a-z0-9_](?:[a-z0-9._]{0,28}[a-z0-9_])?)\/?$/i);
    return match ? [match[1].toLowerCase()] : [];
  }));
  const nextBots = botProfiles.has(username.toLowerCase()) || !bots.trim()
    ? bots
    : `${bots.replace(/\s*$/, '')}\nhttps://www.instagram.com/${username}/\n`;
  await writeFile(botsPath, nextBots, 'utf8');
  await writeFile(batchPath, remaining.replace(/\s*$/, '') + '\n', 'utf8');
}

async function downloadCover(page, url, gridResponse) {
  const host = new URL(url).hostname;
  if (!/(^|\.)(cdninstagram\.com|fbcdn\.net|instagram\.com)$/i.test(host)) {
    throw new Error('Grid image is outside Instagram’s image hosts.');
  }
  const gridBytes = await gridResponse?.body().catch(() => null);
  if (isJpeg(gridBytes)) return gridBytes;

  const response = await page.request.get(url, { timeout: 15_000, maxRedirects: 0 });
  try {
    if (!response.ok()) throw new Error(`HTTP ${response.status()}`);
    const type = response.headers()['content-type'];
    if (!type?.startsWith('image/')) throw new Error('Grid image response was not an image.');
    const bytes = await response.body();
    if (isJpeg(bytes)) return bytes;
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

function isJpeg(bytes) {
  return bytes?.[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

export async function createCoverCollector(page, username, { collectorRoot = root, download = downloadCover } = {}) {
  const base = join(collectorRoot, 'data', username);
  const directory = join(base, 'covers');
  const manifest = join(base, 'covers.json');
  await mkdir(directory, { recursive: true });
  const files = new Set(await readdir(directory));
  const records = new Map((await readJson(manifest, [])).map(record => [record.shortcode, record]));
  const attempted = new Map();
  const downloads = new Map();
  const gridResponses = new Map();
  const rememberImage = (response) => {
    if (response.request().resourceType() !== 'image' || !response.ok()) return;
    if (!response.headers()['content-type']?.startsWith('image/jpeg')) return;
    gridResponses.set(response.url(), response);
    if (gridResponses.size > 128) gridResponses.delete(gridResponses.keys().next().value);
  };

  async function saveCover(shortcode, file, coverUrl) {
    const target = join(directory, file);
    const temporary = `${target}.${process.pid}.tmp`;
    try {
      await writeFile(temporary, await download(page, coverUrl, gridResponses.get(coverUrl)));
      await rename(temporary, target);
      files.add(file);
      records.get(shortcode).cover_file = file;
      records.get(shortcode).cover_url = coverUrl;
      console.log(`@${username} reel ${shortcode}: cover saved (${file}).`);
    } catch (error) {
      console.warn(`@${username} ${shortcode}: ${error.message}`);
      await rm(temporary, { force: true }).catch(cleanupError => console.warn(cleanupError.message));
    }
  }

  page.on('response', rememberImage);
  let finished;
  return {
    async onProgress(items) {
      for (const { shortcode, url, cover_url } of items) {
        if (!/^[\w-]+$/.test(shortcode)) continue;
        const file = `${shortcode}.jpg`;
        const previous = records.get(shortcode);
        const saved = files.has(file);
        records.set(shortcode, {
          shortcode, url, cover_url: saved ? previous?.cover_url || cover_url : cover_url || previous?.cover_url || null,
          cover_file: saved ? file : null
        });
        if (saved || !cover_url || downloads.has(shortcode) || attempted.get(shortcode) === cover_url) continue;
        if (downloads.size >= 5) await Promise.race(downloads.values());
        attempted.set(shortcode, cover_url);
        const task = saveCover(shortcode, file, cover_url).finally(() => downloads.delete(shortcode));
        downloads.set(shortcode, task);
      }
      await writeJson(manifest, [...records.values()]);
    },
    finish() {
      if (!finished) finished = (async () => {
        page.off('response', rememberImage);
        await Promise.all(downloads.values());
        await writeJson(manifest, [...records.values()]);
      })();
      return finished;
    }
  };
}

export async function coverStatus(username, items, collectorRoot = root) {
  const base = join(collectorRoot, 'data', username);
  const records = new Map((await readJson(join(base, 'covers.json'), [])).map(record => [record.shortcode, record]));
  let files;
  try { files = new Set(await readdir(join(base, 'covers'))); }
  catch (error) { if (error.code !== 'ENOENT') throw error; files = new Set(); }
  const missing = items.filter(item => {
    const file = records.get(item.shortcode)?.cover_file;
    return file !== `${item.shortcode}.jpg` || !files.has(file);
  });
  return { total: items.length, saved: items.length - missing.length, missing: missing.map(item => item.shortcode) };
}

const unavailableErrors = new Set([
  'Instagram reports this page is unavailable.',
  'Instagram did not show the profile header.'
]);

export async function collectProfileStages({ runStage, readRun, update }) {
  for (const stage of ['profile', 'covers']) {
    await update({ status: 'running', stage, error: null });
    let result;
    try { result = await runStage(stage); }
    catch (error) {
      await update({ status: 'partial', stage, error: error.message });
      throw error;
    }
    if (result.status === 0) continue;
    const run = stage === 'profile' ? await readRun() : {};
    const error = result.error?.message || run.error || `${stage === 'covers' ? 'Cover collection' : 'Collector'} failed.`;
    if (stage === 'profile' && unavailableErrors.has(run.error)) {
      await update({ status: 'blocked', stage, error });
      return;
    }
    await update({ status: 'partial', stage, error });
    throw new Error(error);
  }
  await update({ status: 'complete', stage: 'done', error: null });
}

function isRunning(pid) {
  if (!pid) return false;
  try { process.kill(pid, 0); return true; }
  catch (error) { return error.code === 'EPERM'; }
}

async function profileResults(job) {
  return Promise.all(job.profiles.map(async username => {
    if (job.results) return { username, ...(job.results[username] || { status: 'queued' }) };
    const run = await readJson(paths(root, username).run);
    const startedHere = Date.parse(run?.started_at) >= Date.parse(job.started_at)
      && run?.scope?.join() === 'profile,reel_grid';
    return { username, status: startedHere ? run.status : 'queued', error: startedHere ? run.error : null };
  }));
}

async function progress() {
  const job = await readJson(jobPath);
  const active = job && isRunning(job.pid);
  if (!job) { console.log('No profile batch recorded.'); return; }
  const results = await profileResults(job);
  const done = results.filter(result => result.status === 'complete').length;
  const review = results.filter(result => ['partial', 'blocked'].includes(result.status)).length;
  const pending = results.filter(result => result.status === 'queued').length;
  const current = results.find(result => result.status === 'running');
  const state = active ? 'running' : job.status === 'stopped' || current || pending ? 'stopped' : 'finished';
  console.log(`Profile batch (${state}): ${done}/${results.length} done, ${results.length - done} remaining, ${review} need review.`);
  if (active && current) console.log(`Current: @${current.username}${current.stage ? ` (${current.stage})` : ''}`);
  if (job.error) console.log(job.error);
}

async function registerProfiles(usernames) {
  const indexPath = join(repo, 'data', 'database', 'profiles', 'index.json');
  const catalogPath = join(repo, 'data', 'dedgram-catalog.json');
  const index = await readJson(indexPath);
  const catalog = await readJson(catalogPath);
  const indexed = new Set(index.profile_keys);
  const cataloged = new Set(catalog.profiles.map(profile => profile.normalized_username || profile.username));
  for (const username of usernames) {
    if (!indexed.has(username)) {
      const file = join(repo, 'data', 'database', 'profiles', `profile-${username}.json`);
      if (!await readJson(file)) await writeJson(file, {
        username, url: `https://www.instagram.com/${username}/`, status: 'Pending'
      });
      index.profile_keys.push(username);
    }
    if (!cataloged.has(username)) catalog.profiles.push({
      username, normalized_username: username, first_seen_at: new Date().toISOString()
    });
  }
  if (catalog.profiles.length !== cataloged.size) await writeJson(catalogPath, catalog);
  if (index.profile_keys.length !== indexed.size) await writeJson(indexPath, index);
}

async function collectBatch() {
  const previous = await readJson(jobPath);
  if (previous && isRunning(previous.pid)) throw new Error('A profile batch is already running.');
  const profiles = await readProfileList(join(repo, 'profiles', 'batch.md'));
  if (!profiles.length) throw new Error('No Instagram profile links found in profiles/batch.md.');
  const job = { profiles, started_at: new Date().toISOString(), pid: process.pid, status: 'running', results: {} };
  await writeJson(jobPath, job);
  try {
    await registerProfiles(profiles);
    for (const [index, username] of profiles.entries()) {
      console.log(`[${index + 1}/${profiles.length}] @${username}`);
      try {
        await collectProfileStages({
          runStage: async stage => {
            if (stage === 'profile') return spawnSync(process.execPath,
              [join(root, 'src', 'collect.mjs'), '--profile-only', '--refresh', '--headless', `--username=${username}`], {
                cwd: root, env: { ...process.env, DEDGRAM_STRICT_HEADLESS: '1' }, stdio: 'inherit', windowsHide: true
              });
            const discovery = await readJson(paths(root, username).discovery, {});
            const status = await coverStatus(username, discovery.reel?.items || []);
            console.log(`@${username}: ${status.saved}/${status.total} reel covers saved.`);
            if (!discovery.reel?.complete || status.missing.length) {
              throw new Error(`Reel cover collection incomplete: ${status.saved}/${status.total} covers saved.`);
            }
            return { status: 0 };
          },
          readRun: () => readJson(paths(root, username).run, {}),
          update: async result => {
            job.results[username] = result;
            await writeJson(jobPath, job);
          }
        });
        await moveCompletedProfileToBots(username);
      } catch (error) {
        throw new Error(`Stopped at @${username}: ${error.message}`, { cause: error });
      }
    }
    job.status = 'finished';
  } catch (error) {
    job.status = 'stopped';
    job.error = error.message;
    throw error;
  } finally {
    job.pid = null;
    await writeJson(jobPath, job);
    await progress();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await (process.argv[2] === 'progress' ? progress() : collectBatch());
}
