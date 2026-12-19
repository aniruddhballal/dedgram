import { createHash, randomUUID } from 'node:crypto';
import { readFile, writeFile, mkdir, rename, readdir, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';

export const digest = value => createHash('sha256').update(value).digest('hex');
export async function json(file, fallback = {}) {
  try { return JSON.parse(await readFile(file, 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return fallback; throw error; }
}
export async function writeChanged(file, value) {
  const bytes = Buffer.isBuffer(value) ? value : Buffer.from(value);
  try { if (bytes.equals(await readFile(file))) return false; }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  await mkdir(dirname(file), { recursive: true });
  const temporary = `${file}.${randomUUID()}.tmp`;
  await writeFile(temporary, bytes);
  await rename(temporary, file);
  return true;
}
export const save = (file, value) => writeChanged(file, JSON.stringify(value, null, 2) + '\n');

// JSON/source inputs are content checked. Large binary files reuse their digest
// only while their size, modification time and change time are unchanged.
export async function tree(directory, memo = {}, prefix = '', accept = () => true) {
  let entries;
  try { entries = await readdir(directory, { withFileTypes: true }); }
  catch (error) { if (error.code === 'ENOENT') return {}; throw error; }
  const result = {};
  const sorted = entries.sort((a, b) => a.name.localeCompare(b.name));
  for (let start = 0; start < sorted.length; start += 24) {
    const rows = await Promise.all(sorted.slice(start, start + 24).map(async entry => {
      const path = join(directory, entry.name);
      const key = prefix + entry.name;
      if (!accept(key, entry.isDirectory())) return {};
      if (entry.isDirectory()) return tree(path, memo, key + '/', accept);
      if (!entry.isFile()) return {};
      const info = await stat(path);
      const stamp = `${info.size}:${info.mtimeMs}:${info.ctimeMs}`;
      const cached = memo[path];
      const hash = /\.(jpg|png|webp)$/i.test(entry.name) && cached?.stamp === stamp
        ? cached.hash : digest(await readFile(path));
      memo[path] = { stamp, hash };
      return { [key]: hash };
    }));
    for (const row of rows) Object.assign(result, row);
  }
  return result;
}

// Preserve the old representative before replacing a file referenced by aliases.
const mediaWrites = new Map();
export async function putMedia(directory, file, bytes, aliases) {
  const pending = (mediaWrites.get(directory) || Promise.resolve()).catch(() => {}).then(() => putMediaNow(directory, file, bytes, aliases));
  mediaWrites.set(directory, pending);
  try { return await pending; }
  finally { if (mediaWrites.get(directory) === pending) mediaWrites.delete(directory); }
}
async function putMediaNow(directory, file, bytes, aliases) {
  const target = aliases[file] || file;
  try { if (bytes.equals(await readFile(join(directory, target)))) return false; }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  const hadAlias = Object.hasOwn(aliases, file);
  const dependents = Object.keys(aliases).filter(key => aliases[key] === file);
  if (dependents.length) {
    const old = await readFile(join(directory, file));
    const retained = `retained-${digest(old)}.jpg`;
    await writeChanged(join(directory, retained), old);
    for (const key of dependents) aliases[key] = retained;
    await save(join(dirname(directory), 'media-aliases.json'), aliases);
  }
  await writeChanged(join(directory, file), bytes);
  if (hadAlias) {
    delete aliases[file];
    await save(join(dirname(directory), 'media-aliases.json'), aliases);
  }
  return true;
}

export async function copyChanged(source, destination) {
  return writeChanged(destination, await readFile(source));
}
