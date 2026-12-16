import { spawn } from 'node:child_process';
import { mkdirSync, appendFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';

// Wrap npm scripts without changing their arguments or recording session cookies.
const [label, ...args] = process.argv.slice(2);
if (!label || !args.length) throw new Error('Usage: run-logged.mjs <script name> <node arguments...>');
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const started = new Date();
const id = `${started.toISOString().replaceAll(':', '-')}-${label}-${randomUUID().slice(0, 8)}`;
const directory = join(root, '.logs', basename(process.cwd()));
mkdirSync(directory, { recursive: true });
const output = join(directory, `${id}.jsonl`);
const summary = join(directory, `${id}.json`);
const redact = value => String(value)
  .replace(/\b(sessionid|csrftoken|authorization|password|access_token)(["']?\s*[:=]\s*["']?)[^\s"'&,;]+/gi, '$1$2[REDACTED]')
  .replace(/https?:\/\/[^\s"<>]+/g, url => url.replace(/\?.*/, '?[REDACTED]'));
const metadata = { script: label, cwd: process.cwd(), started_at: started.toISOString(), status: 'running', pid: process.pid };
const save = () => writeFileSync(summary, JSON.stringify(metadata, null, 2) + '\n');
const event = (stream, text) => appendFileSync(output, JSON.stringify({ at: new Date().toISOString(), stream, text: redact(text) }) + '\n');
const progress = message => { const text = `[run:${label}] ${message}`; console.log(text); event('progress', text); };
save();
progress(`Started. Logs: ${output}`);
const child = spawn(process.execPath, args, { stdio: ['inherit', 'pipe', 'pipe'], env: process.env });
metadata.child_pid = child.pid;
save();
let lastOutput = Date.now();
for (const [stream, terminal] of [['stdout', process.stdout], ['stderr', process.stderr]]) {
  let pending = '';
  child[stream].setEncoding('utf8');
  child[stream].on('data', chunk => {
    lastOutput = Date.now();
    pending += chunk;
    const lines = pending.split(/\r?\n/);
    pending = lines.pop();
    for (const line of lines) { terminal.write(redact(line) + '\n'); event(stream, line); }
  });
  child[stream].on('end', () => { if (pending) { terminal.write(redact(pending)); event(stream, pending); } });
}
const timer = setInterval(() => progress(`Running for ${Math.round((Date.now() - started) / 1000)}s; last output ${Math.round((Date.now() - lastOutput) / 1000)}s ago.`), 15000);
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { metadata.stop_requested = signal; child.kill(signal); });
let finished = false;
const finish = (code, signal, error) => {
  if (finished) return;
  finished = true;
  clearInterval(timer);
  Object.assign(metadata, { finished_at: new Date().toISOString(), duration_ms: Date.now() - started, status: error ? 'failed' : signal ? 'interrupted' : code === 0 ? 'completed' : 'failed', exit_code: code, signal });
  if (error) metadata.error = redact(error.message);
  progress(`${metadata.status} after ${(metadata.duration_ms / 1000).toFixed(1)}s${error ? ': ' + redact(error.message) : ''}.`);
  save();
  process.exitCode = signal === 'SIGINT' ? 130 : signal ? 143 : code || (error ? 1 : 0);
};
child.on('error', error => finish(null, null, error));
child.on('close', (code, signal) => finish(code, signal));
