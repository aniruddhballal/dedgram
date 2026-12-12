import { readdir, readFile, unlink, writeFile, rmdir } from 'node:fs/promises';
import { resolve, join, relative } from 'node:path';
import { createHash } from 'node:crypto';

const repo = resolve(process.argv[2] || process.cwd());
const root = join(repo, 'collector', 'data', 'imports', 'android');

async function filesUnder(directory, prefix = '') {
  const result = [];
  for (const entry of await readdir(join(directory, prefix), { withFileTypes: true })) {
    const name = join(prefix, entry.name);
    if (entry.isDirectory()) result.push(...await filesUnder(directory, name));
    else if (entry.isFile()) result.push(name);
  }
  return result.sort();
}

const archives = (await readdir(root, { withFileTypes: true }))
  .filter(entry => entry.isDirectory())
  .map(entry => entry.name)
  .sort();
const canonical = new Map();
let rawFiles = 0, removedFiles = 0, manifests = 0;

for (const archive of archives) {
  const phone = join(root, archive, 'phone');
  let files;
  try { files = await filesUnder(phone); } catch { continue; }
  const manifestPath = join(root, archive, 'manifest.json');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  const storedFiles = {};
  for (const file of files) {
    const absolute = join(phone, file);
    const hash = createHash('sha256').update(await readFile(absolute)).digest('hex');
    const sourceFile = file.replaceAll('\\', '/');
    rawFiles++;
    const existing = canonical.get(hash);
    if (existing) {
      storedFiles[sourceFile] = existing;
      await unlink(absolute);
      removedFiles++;
    } else {
      const repoPath = relative(repo, absolute).replaceAll('\\', '/');
      canonical.set(hash, repoPath);
      storedFiles[sourceFile] = repoPath;
    }
  }
  manifest.archive_mode = manifest.archive_mode || 'deduplicated-source-files';
  manifest.stored_files = storedFiles;
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  manifests++;
}

// Git does not track empty directories, but remove them from the working tree too.
for (const archive of archives) {
  const phone = join(root, archive, 'phone');
  let files;
  try { files = await filesUnder(phone); } catch { continue; }
  const directories = [...new Set(files.map(file => {
    const parts = file.split(/[\\/]/);
    return parts.slice(0, -1).reduce((path, part) => join(path, part), phone);
  }))].sort((a, b) => b.length - a.length);
  for (const directory of directories) { try { await rmdir(directory); } catch {} }
}

console.log(JSON.stringify({ archives: manifests, raw_files: rawFiles,
  unique_contents: canonical.size, removed_duplicate_files: removedFiles }, null, 2));
