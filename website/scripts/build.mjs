import { verifyCollectionPublication } from '../lib/collection-publication.mjs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildContext, buildInputs } from '../lib/build-context.mjs';
import { digest, json, save, tree } from '../lib/incremental.mjs';
import { prepareText } from './prepare-text.mjs';

const site = resolve(dirname(fileURLToPath(import.meta.url)), '..');
await verifyCollectionPublication(site);
const output = resolve(process.env.DEDGRAM_OUTPUT || join(site, 'dist'));
const cacheFile = resolve(process.env.DEDGRAM_BUILD_CACHE || join(site, '.cache', 'build.json'));
const previous = await json(cacheFile);
const memo = await json(`${cacheFile}.files.json`, previous.memo || {});
console.log('Checking website inputs and existing output...');
const inputs = await buildInputs(site, memo);
const outputs = await tree(output, memo);
await save(`${cacheFile}.files.json`, memo);
if (!process.argv.includes('--full') && inputs.key === previous.key && digest(JSON.stringify(outputs)) === previous.outputKey) {
  console.log('Build unchanged; existing reviewed output preserved.');
} else {
  console.log('Preparing cached text analysis...');
  Object.assign(buildContext, { site, output, inputs, outputs, previous: process.argv.includes('--full') ? {} : previous, pages: {}, text: await prepareText(site) });
  await import('./build-multi.mjs');
  const after = await buildInputs(site, memo);
  if (after.key !== inputs.key) throw new Error('Website inputs changed during build. Run build again before reviewing/deploying.');
  const built = await tree(output, memo);
  await save(cacheFile, { key: inputs.key, outputKey: digest(JSON.stringify(built)), outputs: built, pages: buildContext.pages, memo });
}
