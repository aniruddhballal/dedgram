import { spawnSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { itemAnalysisHandled, profileLevelComplete } from './model.mjs';
import { paths, readJson, readProfileList, writeJson } from './store.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const jobPath = join(root, '.auth', 'reel-detail-batch.json');
const batch2Path = join(root, '..', 'profiles', 'batch2.md');
const botsPath = join(root, '..', 'profiles', 'bots.md');

async function moveCompletedProfileToBots(username) {
  const batch2 = await readFile(batch2Path, 'utf8');
  const bots = await readFile(botsPath, 'utf8');
  const escaped = username.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const profilePattern = new RegExp(`^https://(?:www\\.)?instagram\\.com/${escaped}/?\\s*$`, 'i');
  const remaining = batch2.split(/\r?\n/).filter(line => !profilePattern.test(line)).join('\n');
  const botProfiles = new Set([...bots.split(/\r?\n/)].flatMap(line => {
    const match = line.trim().match(/^https:\/\/(?:www\.)?instagram\.com\/([a-z0-9_](?:[a-z0-9._]{0,28}[a-z0-9_])?)\/?$/i);
    return match ? [match[1].toLowerCase()] : [];
  }));
  const nextBots = botProfiles.has(username.toLowerCase()) || !bots.trim()
    ? bots
    : `${bots.replace(/\s*$/, '')}\nhttps://www.instagram.com/${username}/\n`;
  await writeFile(botsPath, nextBots, 'utf8');
  await writeFile(batch2Path, remaining.replace(/\s*$/, '') + '\n', 'utf8');
}

export function detailCoverage(discovery, items) {
  const reels = discovery.reel?.items || [];
  const records = new Map(items.filter(item => item.kind === 'reel').map(item => [item.url, item]));
  const pending = reels.filter(item => !itemAnalysisHandled(records.get(item.url)));
  return { complete: discovery.reel?.complete === true && pending.length === 0,
    total: reels.length, handled: reels.length - pending.length };
}

function running(pid) {
  if (!pid) return false;
  try { process.kill(pid, 0); return true; }
  catch (error) { return error.code === 'EPERM'; }
}

async function collectBatch2() {
  for (const file of [jobPath, join(root, '.auth', 'profile-batch.json')]) {
    if (running((await readJson(file))?.pid)) throw new Error('A collector batch is already running.');
  }
  const profiles = await readProfileList(join(root, '..', 'profiles', 'batch2.md'));
  if (!profiles.length) throw new Error('No Instagram profile links found in profiles/batch2.md.');
  const job = { profiles, pid: process.pid, started_at: new Date().toISOString(), status: 'running', results: {} };
  await writeJson(jobPath, job);
  try {
    let failed = 0;
    for (const [index, username] of profiles.entries()) {
      console.log(`[${index + 1}/${profiles.length}] @${username}: collecting reel details.`);
      job.results[username] = { status: 'running' };
      await writeJson(jobPath, job);
      try {
        const files = paths(root, username);
        const profile = await readJson(files.profile);
        const discovery = await readJson(files.discovery, {});
        if (profile?.excluded_from_collection || profile?.excluded_from_analysis) {
          throw new Error('Profile is excluded from collection or analysis.');
        }
        if (!profileLevelComplete(profile, discovery)) {
          throw new Error('Collect profile details, an exact post count and a complete reel grid with npm run batch first.');
        }
        const result = spawnSync(process.execPath, [join(root, 'src', 'collect.mjs'),
          `--username=${username}`, '--reels-only', '--skip-profile', '--headless'], {
          cwd: root, env: { ...process.env, DEDGRAM_STRICT_HEADLESS: '1' }, stdio: 'inherit', windowsHide: true
        });
        if (result.error) throw result.error;
        const run = await readJson(files.run, {});
        const coverage = detailCoverage(await readJson(files.discovery, {}), await readJson(files.items, []));
        if (result.status !== 0 || run.status !== 'complete' || !coverage.complete) {
          throw new Error(run.error || `Deep analysis incomplete: ${coverage.handled}/${coverage.total} reels handled${result.signal ? `; process stopped by ${result.signal}` : ''}.`);
        }
        job.results[username] = { status: 'complete', ...coverage };
        await moveCompletedProfileToBots(username);
        await writeJson(jobPath, job);
        console.log(`@${username}: deep analysis complete (${coverage.handled}/${coverage.total} reels).`);
      } catch (error) {
        job.results[username] = { status: 'partial', error: error.message };
        failed += 1;
        await writeJson(jobPath, job);
        console.error(`@${username}: deep analysis incomplete; continuing to the next profile: ${error.message}`);
      }
    }
    job.status = 'finished';
    if (failed) job.error = `${failed} profile${failed === 1 ? '' : 's'} incomplete; remaining profiles were processed.`;
  } catch (error) {
    job.status = 'stopped';
    job.error = error.message;
    throw error;
  } finally {
    job.pid = null;
    await writeJson(jobPath, job);
    const done = Object.values(job.results).filter(result => result.status === 'complete').length;
    console.log(`Deep analysis batch (${job.status}): ${done}/${profiles.length} profiles complete.`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  collectBatch2().catch(error => { console.error(error.message); process.exitCode = 1; });
}
