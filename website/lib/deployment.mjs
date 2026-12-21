import { mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { buildInputs } from './build-context.mjs';
import { copyChanged, digest, json, save, tree } from './incremental.mjs';
import { verifyCollectionPublication } from './collection-publication.mjs';

export function deploymentFlags(argv = [], env = {}) {
  const enabled = value => ['1', 'true'].includes(String(value).toLowerCase());
  return {
    checkOnly: argv.includes('--check'),
    dryRun: argv.includes('--dry-run') || enabled(env.npm_config_dry_run),
    preview: argv.includes('--preview') || enabled(env.npm_config_preview)
  };
}

export async function packageDeployment(site, { projectRoot = site } = {}) {
  if ((await json(join(site, 'snapshot/manual-cover-publication.json'))).mode === 'manual_collections') await verifyCollectionPublication(site);
  const cache = await json(join(site, '.cache', 'build.json'));
  if (!cache.key) throw new Error('Run npm run build and review with npm run serve before deploying.');
  const packagingCache = await json(join(site, '.cache', 'deploy.json'));
  const memo = { ...(cache.memo || {}), ...(packagingCache.memo || {}) };
  const inputs = await buildInputs(site, memo);
  const output = join(site, 'dist');
  const files = await tree(output, memo);
  if (inputs.key !== cache.key || digest(JSON.stringify(files)) !== cache.outputKey) {
    throw new Error('The build is stale or dist has changed. Run npm run build, then npm run serve before deploying.');
  }
  const stage = join(projectRoot, '.vercel', 'output');
  const staticRoot = join(stage, 'static');
  await mkdir(staticRoot, { recursive: true });
  const staged = await tree(staticRoot, memo);
  for (const [name, hash] of Object.entries(files)) {
    if (staged[name] !== hash) await copyChanged(join(output, name), join(staticRoot, name));
  }
  for (const name of Object.keys(staged)) if (!(name in files)) await rm(join(staticRoot, name));
  await save(join(stage, 'config.json'), {
    version: 3,
    routes: [
      { src: '^/$', dest: '/index.html' },
      { src: '^/(profiles|overview)$', status: 308, headers: { Location: '/$1/' } },
      { src: '^/profiles/([^/]+)$', status: 308, headers: { Location: '/profiles/$1/' } },
      { handle: 'filesystem' },
      { src: '^/profiles/?$', dest: '/profiles/index.html' },
      { src: '^/profiles/([^/]+)/?$', dest: '/profiles/$1/index.html' },
      { src: '^/overview/?$', dest: '/overview/index.html' }
    ]
  });
  // Do not publish a mixture if a build or sync ran while packaging.
  if (digest(JSON.stringify(await tree(staticRoot, memo))) !== cache.outputKey
    || (await buildInputs(site, memo)).key !== cache.key) throw new Error('Inputs changed while packaging. Rebuild and review again.');
  await save(join(site, '.cache', 'deploy.json'), { memo });
  return stage;
}
