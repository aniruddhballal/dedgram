import { spawnSync } from 'node:child_process';

// The normal publishing path is the locally reviewed, prebuilt artifact.
// Opt in to Git builds only when a remote build is intentionally wanted.
if (process.env.DEDGRAM_GIT_BUILD !== '1') {
  console.log('Skipping Git build: deploy the reviewed local output with npm run deploy.');
  process.exit(0);
}
const base = process.env.VERCEL_GIT_PREVIOUS_SHA || 'HEAD^';
const diff = spawnSync('git', ['diff', '--name-only', base, 'HEAD'], { encoding: 'utf8' });
if (diff.status !== 0) process.exit(1); // Missing history must not hide a needed build.
const relevant = diff.stdout.split(/\r?\n/).some(file => /^(website\/|scripts\/run-logged\.mjs$|vercel\.json$)/.test(file));
console.log(relevant ? 'Website inputs changed; building.' : 'No website inputs changed; skipping build.');
process.exit(relevant ? 1 : 0);
