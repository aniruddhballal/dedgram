import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import jpeg from '../../website/node_modules/jpeg-js/index.js';
import { saveProfilePicture } from '../src/browser.mjs';
import { readOriginalProfilePicture, writeOriginalProfilePicture, profileImageInfo } from '../src/profile-picture.mjs';

const image = value => jpeg.encode({ width: 24, height: 24, data: Buffer.alloc(24 * 24 * 4, value) }, 90).data;
const temporary = async fn => {
  const root = await mkdtemp(join(tmpdir(), 'dedgram-original-photo-'));
  try { await fn(join(root, 'profile.jpg')); } finally { await rm(root, { recursive: true, force: true }); }
};
function fakePage(bytes, status = 200) {
  const element = { isVisible: async () => true, evaluate: async () => 'https://test.cdninstagram.com/photo.jpg',
    screenshot: async () => { throw new Error('Screenshots must never be used for profile photos'); } };
  return { locator: () => ({ first: () => element }), request: { get: async () => ({ ok: () => status === 200, status: () => status,
    body: async () => bytes, dispose: async () => {} }) } };
}

test('collector saves original image bytes and provenance without screenshotting the rendered avatar', () => temporary(async destination => {
  const bytes = image(90);
  assert.equal(await saveProfilePicture(fakePage(bytes), destination), true);
  assert.ok((await readFile(destination)).equals(bytes));
  const original = await readOriginalProfilePicture(destination);
  assert.equal(original.metadata.source, 'original_image');
  assert.equal(original.metadata.width, 24);
  assert.ok(original.bytes.equals(bytes));
}));

test('failed downloads preserve the previous original, and unverified replacements are rejected', () => temporary(async destination => {
  const bytes = image(80);
  await writeOriginalProfilePicture(destination, bytes);
  await assert.rejects(saveProfilePicture(fakePage(Buffer.from('Forbidden'), 403), destination), /403/);
  assert.ok((await readFile(destination)).equals(bytes));
  await writeFile(destination, image(100));
  assert.equal(await readOriginalProfilePicture(destination), null);
}));

test('legacy circular captures without provenance cannot overwrite an original website avatar', () => temporary(async destination => {
  await writeFile(destination, image(120));
  assert.equal(await readOriginalProfilePicture(destination), null);
}));

test('non-square captures and invalid image data are rejected', () => temporary(async destination => {
  const rectangle = jpeg.encode({ width: 25, height: 24, data: Buffer.alloc(25 * 24 * 4, 100) }, 90).data;
  await assert.rejects(saveProfilePicture(fakePage(rectangle), destination), /not square/);
  assert.throws(() => profileImageInfo(Buffer.from('not an image')), /Unsupported/);
  const png = Buffer.alloc(24); Buffer.from([137,80,78,71,13,10,26,10]).copy(png);
  png.writeUInt32BE(150,16); png.writeUInt32BE(150,20);
  assert.equal(profileImageInfo(png).content_type, 'image/png');
}));
