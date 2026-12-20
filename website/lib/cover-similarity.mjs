import { readFile, stat, mkdir, writeFile, rename } from 'node:fs/promises';
import { dirname } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import jpeg from 'jpeg-js';

const readJson = async (file, fallback) => {
  try { return JSON.parse(await readFile(file, 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return fallback; throw error; }
};
function fingerprint(bytes) {
  const { width, height, data } = jpeg.decode(bytes, { useTArray: true, formatAsRGBA: false, maxResolutionInMP: 12 });
  const colors = [];
  // Same sampling as the old visual grouping: reuse its content-keyed cache.
  for (let row = 0; row < 12; row++) for (let column = 0; column < 12; column++) {
    const rgb = [0, 0, 0];
    for (const dy of [0.2, 0.5, 0.8]) for (const dx of [0.2, 0.5, 0.8]) {
      const offset = (Math.floor((row + dy) * height / 12) * width + Math.floor((column + dx) * width / 12)) * 3;
      for (let channel = 0; channel < 3; channel++) rgb[channel] += data[offset + channel];
    }
    colors.push(...rgb.map(value => Math.round(value / 9)));
  }
  return { colors, aspect: width / height };
}
const valid = value => value?.colors?.length === 432 && value.colors.every(Number.isFinite) && value.aspect > 0;
export function visualDistance(a, b) {
  if (!valid(a) || !valid(b)) return Infinity;
  let total = 0;
  for (let i = 0; i < a.colors.length; i++) total += Math.abs(a.colors[i] - b.colors[i]);
  return total / a.colors.length + 40 * Math.abs(Math.log(a.aspect / b.aspect));
}

export async function prepareCoverSimilarity(records, cacheFile, legacyFile, onProgress = () => {}) {
  const saved = await readJson(cacheFile, {});
  const files = saved.version === 1 ? saved.files || {} : {};
  const fingerprints = { ...await readJson(legacyFile, {}), ...(saved.version === 1 ? saved.fingerprints || {} : {}) };
  const byId = new Map();
  const stats = { total: records.length, decoded: 0, reused: 0, unreadable: 0 };
  let dirty = saved.version !== 1;
  const checkpoint = async () => {
    if (!dirty) return;
    await mkdir(dirname(cacheFile), { recursive: true });
    const temporary = `${cacheFile}.${randomUUID()}.tmp`;
    await writeFile(temporary, JSON.stringify({ version: 1, files, fingerprints }));
    await rename(temporary, cacheFile); dirty = false;
  };
  for (let index = 0; index < records.length; index++) {
    const record = records[index];
    try {
      const info = await stat(record.file);
      const stamp = `${info.size}:${info.mtimeMs}:${info.ctimeMs}`;
      const previous = files[record.file];
      let digest = previous?.stamp === stamp ? previous.digest : null;
      let bytes;
      if (!digest) { bytes = await readFile(record.file); digest = createHash('sha256').update(bytes).digest('hex'); files[record.file] = { stamp, digest }; dirty = true; }
      if (!Object.hasOwn(fingerprints, digest)) {
        try { fingerprints[digest] = fingerprint(bytes || await readFile(record.file)); stats.decoded++; }
        catch { fingerprints[digest] = null; }
        dirty = true;
      } else stats.reused++;
      if (valid(fingerprints[digest])) byId.set(record.id, fingerprints[digest]); else stats.unreadable++;
    } catch { stats.unreadable++; }
    if ((index + 1) % 500 === 0 || index + 1 === records.length) onProgress({ processed: index + 1, ...stats });
    if ((index + 1) % 5000 === 0) await checkpoint();
  }
  await checkpoint();
  let lastReference = Symbol('unranked'), positions;
  return {
    stats,
    rank(reference, candidates) {
      if (lastReference !== reference) {
        const image = byId.get(reference);
        const ordered = records.map((record, index) => ({ id: record.id, index, distance: visualDistance(image, byId.get(record.id)) }))
          .sort((a, b) => a.distance - b.distance || a.index - b.index);
        positions = new Map(ordered.map((row, index) => [row.id, index]));
        lastReference = reference;
      }
      return [...candidates].sort((a, b) => positions.get(a.id) - positions.get(b.id));
    }
  };
}
