import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, basename } from 'node:path';

const runner = resolve('scripts/run-logged.mjs');
const run = (cwd, code) => new Promise(resolveResult => {
  const child = spawn(process.execPath, [runner, 'fixture', '-e', code], { cwd, stdio: 'ignore' });
  child.on('close', code => resolveResult(code));
});
test('run logs preserve output, failure status, timing and redact secrets', async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'dedgram-log-test-'));
  const logs = resolve('.logs', basename(cwd));
  try {
    assert.equal(await run(cwd, 'console.log("@example reel abc: saved"); console.error("sessionid=secret123 https://example.com/image?token=private"); process.exitCode=7;'), 7);
    const files = await readdir(logs);
    const summary = JSON.parse(await readFile(join(logs, files.find(f => f.endsWith('.json'))), 'utf8'));
    assert.equal(summary.status, 'failed');
    assert.equal(summary.exit_code, 7);
    assert.ok(summary.duration_ms >= 0);
    assert.ok(summary.finished_at);
    const transcript = await readFile(join(logs, files.find(f => f.endsWith('.jsonl'))), 'utf8');
    assert.match(transcript, /@example reel abc: saved/);
    assert.match(transcript, /REDACTED/);
    assert.doesNotMatch(transcript, /secret123|token=private/);
    assert.equal(await run(cwd, 'console.log("done")'), 0);
    const summaries = await Promise.all((await readdir(logs)).filter(f => f.endsWith('.json')).map(async f => JSON.parse(await readFile(join(logs, f), 'utf8'))));
    assert.ok(summaries.some(s => s.status === 'completed'));
  } finally {
    await rm(cwd, { recursive: true, force: true });
    await rm(logs, { recursive: true, force: true });
  }
});
