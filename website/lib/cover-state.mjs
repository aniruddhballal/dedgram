import { join } from 'node:path';
import { readFile } from 'node:fs/promises';
import { digest, tree } from './incremental.mjs';

export async function coverSignature(snapshot, memo = {}) {
  const inputs = await tree(snapshot, memo, '', (name, directory) => directory || name.startsWith('media/') || name.endsWith('/items.json') || name.endsWith('/discovery.json') || ['index.json', 'reel-covers.json', 'media-aliases.json'].includes(name));
  for (const name of Object.keys(inputs)) if (name.endsWith('.json')) inputs[name] = digest((await readFile(join(snapshot, name), 'utf8')).replaceAll('\r\n', '\n'));
  const code = await Promise.all(['../scripts/deduplicate-cover.mjs', './reused-covers.mjs', './saved-observations.mjs', './cover-state.mjs'].map(name => readFile(new URL(name, import.meta.url), 'utf8')));
  return digest(JSON.stringify(inputs) + code.join('').replaceAll('\r\n', '\n'));
}
