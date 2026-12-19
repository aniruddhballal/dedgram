import { createHash } from 'node:crypto';
import { readFile, mkdir, writeFile, rename } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { readJson, writeJson } from './store.mjs';

export const pictureDigest = bytes => createHash('sha256').update(bytes).digest('hex');
export function profileImageInfo(bytes) {
  if (bytes.length >= 24 && bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) {
    return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20), content_type: 'image/png' };
  }
  if (bytes.length >= 30 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') {
    const type = bytes.toString('ascii', 12, 16);
    if (type === 'VP8X') return { width: 1 + bytes.readUIntLE(24, 3), height: 1 + bytes.readUIntLE(27, 3), content_type: 'image/webp' };
    if (type === 'VP8 ' && bytes.subarray(23, 26).equals(Buffer.from([157,1,42]))) return { width: bytes.readUInt16LE(26) & 16383, height: bytes.readUInt16LE(28) & 16383, content_type: 'image/webp' };
    if (type === 'VP8L' && bytes[20] === 47) {
      const bits = bytes.readUInt32LE(21);
      return { width: 1 + (bits & 16383), height: 1 + ((bits >>> 14) & 16383), content_type: 'image/webp' };
    }
  }
  if (bytes[0] === 255 && bytes[1] === 216) {
    let offset = 2;
    while (offset + 4 < bytes.length) {
      if (bytes[offset] !== 255) break;
      while (bytes[offset] === 255) offset++;
      const marker = bytes[offset++];
      if (marker === 217 || marker === 218) break;
      const size = bytes.readUInt16BE(offset);
      if (size < 2 || offset + size > bytes.length) break;
      if ([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(marker) && size >= 7) {
        return { width: bytes.readUInt16BE(offset + 5), height: bytes.readUInt16BE(offset + 3), content_type: 'image/jpeg' };
      }
      offset += size;
    }
  }
  throw new Error('Unsupported or invalid original profile image.');
}

export async function downloadProfilePicture(url, { request, fetchImpl = fetch } = {}) {
  const parsed = new URL(url);
  if (parsed.protocol !== 'https:' || !/(^|\.)(cdninstagram\.com|fbcdn\.net|instagram\.com)$/i.test(parsed.hostname)) throw new Error('Profile image is outside Instagram image hosts.');
  let bytes;
  if (request) {
    const response = await request.get(url, { timeout: 15000, maxRedirects: 0, headers: { accept: 'image/jpeg,image/png,image/webp' } });
    try {
      if (!response.ok()) throw new Error(`Profile image download returned HTTP ${response.status()}.`);
      bytes = await response.body();
    } finally { await response.dispose(); }
  } else {
    const response = await fetchImpl(url, { redirect: 'error', signal: AbortSignal.timeout(15000), headers: { accept: 'image/jpeg,image/png,image/webp' } });
    if (!response.ok) throw new Error(`Profile image download returned HTTP ${response.status}.`);
    bytes = Buffer.from(await response.arrayBuffer());
  }
  const info = profileImageInfo(bytes);
  if (!info.width || info.width !== info.height) throw new Error('Original profile image is not square; existing photo preserved.');
  return bytes;
}

export async function writeOriginalProfilePicture(destination, bytes, provenance = {}) {
  const info = profileImageInfo(bytes);
  if (!info.width || info.width !== info.height) throw new Error('Refusing to cache a non-square profile image.');
  await mkdir(dirname(destination), { recursive: true });
  const temporary = `${destination}.original.tmp`;
  await writeFile(temporary, bytes);
  await rename(temporary, destination);
  const metadata = { schema_version: 1, source: 'original_image', ...provenance, ...info,
    sha256: pictureDigest(bytes), saved_at: new Date().toISOString() };
  await writeJson(join(dirname(destination), 'profile-picture.json'), metadata);
  return metadata;
}

export async function readOriginalProfilePicture(destination) {
  const metadata = await readJson(join(dirname(destination), 'profile-picture.json'));
  if (metadata?.source !== 'original_image') return null;
  let bytes;
  try { bytes = await readFile(destination); } catch (error) { if (error.code === 'ENOENT') return null; throw error; }
  if (pictureDigest(bytes) !== metadata.sha256) return null;
  const info = profileImageInfo(bytes);
  if (!info.width || info.width !== info.height) return null;
  return { bytes, metadata };
}
