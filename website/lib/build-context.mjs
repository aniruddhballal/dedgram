import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { digest, tree } from './incremental.mjs';

export const buildContext = {};
export async function buildInputs(site, memo = {}) {
  const snapshot = await tree(join(site, 'snapshot'), memo);
  const code = { ...await tree(join(site, 'scripts')), ...Object.fromEntries(Object.entries(await tree(join(site, 'lib'))).map(([key, value]) => ['lib/' + key, value])), ...Object.fromEntries(Object.entries(await tree(join(site, 'src'), memo)).map(([key, value]) => ['src/' + key, value])) };
  for (const name of ['package.json', 'package-lock.json']) {
    try { code[name] = digest(await readFile(join(site, name))); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const template = digest(JSON.stringify(code) + day + process.version);
  return { snapshot, template, key: digest(JSON.stringify(snapshot) + template) };
}
