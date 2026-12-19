import { spawn } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { linkedVercelProject } from '../lib/vercel-link.mjs';
import { deploymentFlags, packageDeployment } from '../lib/deployment.mjs';

const site = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const flags = deploymentFlags(process.argv.slice(2), process.env);
const project = await linkedVercelProject(site);
if (!flags.checkOnly) {
  if (!project) throw new Error('First run npx vercel@69.5.1 link from website/ and select the existing dedgram project.');
}
console.log(`Deployment mode: ${flags.checkOnly ? 'local packaging check' : flags.dryRun ? 'dry-run validation (no upload)' : flags.preview ? 'preview deployment' : 'production deployment'}.`);
const stage = await packageDeployment(site, { projectRoot: project?.projectRoot || site });
console.log(`Verified local build packaged at ${stage}. No website rebuild needed.`);
if (!flags.checkOnly) {
  const args = ['vercel@69.5.1', 'deploy', '--prebuilt', '--archive=tgz', '--project', project.projectId, '--scope', project.orgId];
  if (!flags.preview) args.push('--prod');
  if (flags.dryRun) args.push('--dry');
  const child = spawn(process.platform === 'win32' ? 'npx.cmd' : 'npx', args, {
    cwd: project.projectRoot, stdio: 'inherit', shell: process.platform === 'win32'
  });
  child.on('error', error => { console.error(error.message); process.exitCode = 1; });
  child.on('exit', code => { process.exitCode = code ?? 1; });
}
