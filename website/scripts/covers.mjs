import http from 'node:http';
import { readFile, mkdir, open, unlink } from 'node:fs/promises';
import { unlinkSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve, join } from 'node:path';
import { coverCatalog, manualCoverStore } from '../lib/manual-covers.mjs';
import { prepareCoverSimilarity } from '../lib/cover-similarity.mjs';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const port = Number(process.env.COVERS_PORT || 3100);
const lockFile = join(repo, 'website/.cache/manual-covers.lock');
await mkdir(join(repo, 'website/.cache'), { recursive: true });
let ownsLock = false;
for (let attempt = 0; attempt < 2; attempt++) {
  try {
    const lock = await open(lockFile, 'wx');
    await lock.writeFile(JSON.stringify({ pid: process.pid, port }));
    await lock.close(); ownsLock = true; break;
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    const previous = JSON.parse(await readFile(lockFile, 'utf8'));
    let alive = true;
    try { process.kill(previous.pid, 0); } catch (error) { if (error.code === 'ESRCH') alive = false; else throw error; }
    if (alive) {
      console.log(`Cover matcher is already running: http://localhost:${previous.port}. Use that page; no second session was started.`);
      process.exit(0);
    }
    await unlink(lockFile);
  }
}
if (!ownsLock) throw new Error('Could not lock the cover session.');
process.on('exit', () => { try { unlinkSync(lockFile); } catch {} });
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(0));
console.log('Indexing saved reel covers (no images are downloaded)...');
const catalog = await coverCatalog(repo);
const images = new Map(catalog.map(row => [row.id, row.file]));
console.log('Preparing visual similarity (reusing saved fingerprints; new results stay in .cache)...');
const similarity = await prepareCoverSimilarity(catalog, join(repo, 'website/.cache/cover-similarity.json'),
  join(repo, 'website/snapshot/cover-fingerprints.json'), progress => console.log(`Similarity cache ${progress.processed}/${progress.total}; ${progress.decoded} decoded, ${progress.reused} reused.`));
const mappingFile = join(repo, 'data/database/manual-cover-groups.json');
const store = await manualCoverStore(catalog, mappingFile, { similarity });
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    const reply = (status, value) => { res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(value)); };
    if (req.method === 'GET' && url.pathname === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(await readFile(new URL('../tools/covers.html', import.meta.url)));
    } else if (req.method === 'GET' && ['/assets/site.css', '/assets/favicon.svg'].includes(url.pathname)) {
      const name = url.pathname.split('/').pop();
      res.writeHead(200, { 'Content-Type': name.endsWith('.css') ? 'text/css' : 'image/svg+xml' });
      res.end(await readFile(new URL(`../src/${name}`, import.meta.url)));
    } else if (req.method === 'GET' && url.pathname === '/api/state') reply(200, store.view());
    else if (req.method === 'POST' && url.pathname === '/api/action') {
      if (req.headers.origin && req.headers.origin !== `http://${req.headers.host}`) return reply(403, { error: 'Local session only.' });
      if (!req.headers['content-type']?.startsWith('application/json')) return reply(415, { error: 'JSON required.' });
      let body = '';
      for await (const chunk of req) { body += chunk; if (body.length > 1024 * 1024) return reply(413, { error: 'Request too large.' }); }
      reply(200, await store.mutate(JSON.parse(body)));
    } else if (req.method === 'GET' && url.pathname.startsWith('/image/')) {
      const file = images.get(url.pathname.slice(7));
      if (!file) return reply(404, { error: 'Unknown image.' });
      res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=3600' }); res.end(await readFile(file));
    } else reply(404, { error: 'Not found.' });
  } catch (error) {
    res.writeHead(error.status || 400, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: error.message }));
  }
});
server.on('error', error => {
  console.error(error.code === 'EADDRINUSE' ? `Port ${port} is in use. Close the older cover helper before starting this one.` : error);
  process.exitCode = 1;
});
server.on('listening', () => {
  console.log(`Cover matcher: http://localhost:${port} (${catalog.length.toLocaleString()} reel covers)`);
  console.log(`Selections save immediately to ${resolve(mappingFile)}`);
});
server.listen(port, '127.0.0.1');
