import { join } from 'node:path';
import { readFile } from 'node:fs/promises';
import { digest, tree } from './incremental.mjs';

export async function coverSignature(snapshot, memo = {}) {
  const media = await tree(join(snapshot, 'media'), memo);
  const inputs = await Promise.all(['manual-cover-publication.json', 'media-aliases.json'].map(async name =>
    (await readFile(join(snapshot, name), 'utf8')).replaceAll('\r\n', '\n')));
  return digest(JSON.stringify(media) + inputs.join(''));
}
