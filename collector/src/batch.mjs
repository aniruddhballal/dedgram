import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { paths, readJson, readProfileList, writeJson } from './store.mjs';
import { collectProfileStages } from './batch-stages.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const repo = join(root, '..');
const jobPath = join(root, '.auth', 'profile-batch.json');
const uiJobPath = process.env.COLLECTOR_UI_JOB_PATH || join(root, 'data', 'ui-job.json');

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
  const [job, ui] = await Promise.all([readJson(jobPath), readJson(uiJobPath)]);
  const active = job && isRunning(job.pid);
  if (!active && ui && (ui.status === 'running' || !job || Date.parse(ui.started_at) > Date.parse(job.started_at))) {
    const done = ui.profiles.filter(name => ['complete', 'skipped'].includes(ui.results[name]?.status)).length;
    const review = ui.profiles.filter(name => ['failed', 'needs_review'].includes(ui.results[name]?.status)).length;
    console.log(`Collector UI batch (${ui.status}): ${done}/${ui.profiles.length} done, ${ui.profiles.length - done} remaining, ${review} need review.`);
    if (ui.current) console.log(`Current: @${ui.current}`);
    return;
  }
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
  const profiles = await readProfileList(join(repo, 'profiles', 'bots.md'));
  if (!profiles.length) throw new Error('No Instagram profile links found in profiles/bots.md.');
  const job = { profiles, started_at: new Date().toISOString(), pid: process.pid, status: 'running', results: {} };
  await writeJson(jobPath, job);
  try {
    await registerProfiles(profiles);
    for (const [index, username] of profiles.entries()) {
      console.log(`[${index + 1}/${profiles.length}] @${username}`);
      try {
        await collectProfileStages({
          runStage: stage => spawnSync(process.execPath, stage === 'profile'
            ? [join(root, 'src', 'cli.mjs'), 'collect', '--profile-only', '--headless', `--username=${username}`]
            : [join(root, 'src', 'batch-cover.mjs'), `--username=${username}`], {
            cwd: root, env: { ...process.env, DEDGRAM_STRICT_HEADLESS: '1' }, stdio: 'inherit', windowsHide: true
          }),
          readRun: () => readJson(paths(root, username).run, {}),
          update: async result => {
            job.results[username] = result;
            await writeJson(jobPath, job);
          }
        });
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

await (process.argv[2] === 'progress' ? progress() : collectBatch());
