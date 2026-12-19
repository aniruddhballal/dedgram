import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import jpeg from 'jpeg-js';

const gridSize = 12;

function fingerprint(bytes) {
  const { width, height, data } = jpeg.decode(bytes, {
    useTArray: true, formatAsRGBA: false, maxResolutionInMP: 12
  });
  const colors = [];
  for (let row = 0; row < gridSize; row++) {
    for (let column = 0; column < gridSize; column++) {
      const rgb = [0, 0, 0];
      for (const dy of [0.2, 0.5, 0.8]) {
        for (const dx of [0.2, 0.5, 0.8]) {
          const x = Math.floor((column + dx) * width / gridSize);
          const y = Math.floor((row + dy) * height / gridSize);
          const offset = (y * width + x) * 3;
          for (let channel = 0; channel < 3; channel++) rgb[channel] += data[offset + channel];
        }
      }
      colors.push(...rgb.map(value => Math.round(value / 9)));
    }
  }
  return { colors, aspect: width / height };
}

function sameCover(first, second) {
  if (!first || !second || Math.abs(Math.log(first.aspect / second.aspect)) > 0.08) return false;
  const maxDifference = first.colors.length * 7;
  let difference = 0;
  for (let index = 0; index < first.colors.length; index++) {
    difference += Math.abs(first.colors[index] - second.colors[index]);
    if (difference > maxDifference) return false;
  }
  return true;
}

export async function findReusedCovers(mediaDir, reels, { aliases = {}, fingerprints = {}, decisions = {}, digests = {}, onProgress = () => {} } = {}) {
  const ownerByShortcode = new Map();
  for (const { shortcode, username } of reels) {
    if (shortcode && username && !ownerByShortcode.has(shortcode)) ownerByShortcode.set(shortcode, username);
  }

  const present = new Set((await readdir(mediaDir, { withFileTypes: true })).filter(entry => entry.isFile()).map(entry => entry.name));
  const files = [...new Set([...present, ...Object.keys(aliases)])].filter(file => file.endsWith('.jpg') && ownerByShortcode.has(file.slice(0, -4))).sort();
  const groups = [];
  const byDigest = new Map();
  const oldPositions = new Map((decisions.representatives || []).map((value, index) => [value, index]));
  const oldRecords = decisions.records || {};
  const records = {};
  const known = [], added = [], byRepresentative = new Map();
  const lowerBound = value => {
    let low = 0, high = known.length;
    while (low < high) { const middle = (low + high) >>> 1; if (known[middle].position < value) low = middle + 1; else high = middle; }
    return low;
  };
  let scanned = 0;
  let processed = 0;
  for (const file of files) {
    if (++processed % 250 === 0 || processed === files.length) onProgress({ processed, total: files.length, file });
    const physical = aliases[file] || file;
    let bytes;
    const digest = digests[physical] || createHash('sha256').update(bytes = await readFile(join(mediaDir, physical))).digest('hex');
    let group = byDigest.get(digest);
    if (!group) {
      let image;
      try {
        image = Object.hasOwn(fingerprints, digest) ? fingerprints[digest] : fingerprint(bytes || await readFile(join(mediaDir, physical)));
        fingerprints[digest] = image;
        if (!image) continue;
      } catch {
        fingerprints[digest] = null;
        continue;
      }
      const cached = oldRecords[digest];
      // A previous comparison remains valid even if unrelated representatives
      // were inserted or removed. Only new or previously untested candidates
      // need a color comparison; preserve the original greedy ordering.
      const candidates = cached ? [...added, ...known.slice(lowerBound(cached.checked)).map(entry => entry.group), ...(byRepresentative.has(cached.matched) ? [byRepresentative.get(cached.matched)] : [])].sort((a, b) => a.index - b.index) : groups;
      group = candidates.find(candidate => candidate.digest === cached?.matched || sameCover(candidate.image, image));
      records[digest] = { checked: group ? group.index + 1 : groups.length, matched: group?.digest || null };
      if (!group) {
        group = { file, image, digest, index: groups.length, reels: 0, profiles: new Set() };
        groups.push(group);
        byRepresentative.set(digest, group);
        if (oldPositions.has(digest)) {
          const position = oldPositions.get(digest);
          known.splice(lowerBound(position), 0, { position, group });
        } else added.push(group);
      }
      byDigest.set(digest, group);
    }
    group.reels++;
    group.profiles.add(ownerByShortcode.get(file.slice(0, -4)));
    scanned++;
  }

  decisions.representatives = groups.map(group => group.digest);
  decisions.records = records;
  return {
    scanned,
    groups: groups.filter(group => group.reels > 1)
      .map(({ file, reels, profiles }) => ({ file, reels, profiles: profiles.size, usernames: [...profiles].sort() }))
      .sort((a, b) => b.reels - a.reels || b.profiles - a.profiles || a.file.localeCompare(b.file))
  };
}
