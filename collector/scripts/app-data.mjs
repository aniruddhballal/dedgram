import { execFileSync } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readdir, rm } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { importAndroidData } from './import-android-data.mjs';

function desktopDirectory() {
  if (process.platform === 'linux') {
    try {
      const directory = execFileSync('xdg-user-dir', ['DESKTOP'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
      if (directory) return directory;
    } catch { /* Use the standard Desktop path when XDG tools are unavailable. */ }
  }
  return join(homedir(), 'Desktop');
}

export async function importAppData({ source = desktopDirectory(), repo = resolve(import.meta.dirname, '../..'), apply = true } = {}) {
  source = resolve(source);
  const files = (await readdir(source, { withFileTypes: true }))
    .filter(entry => entry.isFile() && /^reels-[a-z0-9._]{1,30}\.json$/.test(entry.name))
    .map(entry => entry.name).sort();
  if (!files.length) return { mode: apply ? 'apply' : 'dry-run', source, files: [], message: 'No reels-*.json exports found. Nothing changed.' };
  const staged = await mkdtemp(join(tmpdir(), 'dedgram-app-data-'));
  try {
    await mkdir(join(staged, 'reels'));
    for (const file of files) await copyFile(join(source, file), join(staged, 'reels', file));
    const summary = await importAndroidData({ repo, source: staged, apply });
    return { source, files, ...summary };
  } finally {
    await rm(staged, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const source = process.argv.find(arg => arg.startsWith('--source='))?.slice(9);
  console.log(JSON.stringify(await importAppData({ source, apply: !process.argv.includes('--dry-run') }), null, 2));
}
