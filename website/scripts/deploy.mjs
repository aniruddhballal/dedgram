import { spawn } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { json } from '../lib/incremental.mjs';
import { packageDeployment } from '../lib/deployment.mjs';

const site = resolve(dirname(fileURLToPath(import.meta.url)), '..');
if (!process.argv.includes('--check')) {
  const project = await json(join(site, '.vercel', 'project.json'));
  if (!project.projectId || !project.orgId) throw new Error('First run npx vercel@69.5.1 link from website/ and select the existing dedgram project.');
}
const stage = await packageDeployment(site);
console.log(`Verified local build packaged at ${stage}. No website rebuild needed.`);
if (!process.argv.includes('--check')) {
  const args = ['vercel@69.5.1', 'deploy', '--prebuilt'];
  if (!process.argv.includes('--preview')) args.push('--prod');
  const child = spawn(process.platform === 'win32' ? 'npx.cmd' : 'npx', args, {
    cwd: site, stdio: 'inherit', shell: process.platform === 'win32'
  });
  child.on('error', error => { console.error(error.message); process.exitCode = 1; });
  child.on('exit', code => { process.exitCode = code ?? 1; });
}
