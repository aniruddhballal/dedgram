import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const candidates = process.platform === 'win32' ? ['py', 'python', 'python3'] : ['python3', 'python'];
const python = candidates.find(command => {
  const probe = spawnSync(command, ['-c', 'import sys; sys.exit(0 if sys.version_info.major == 3 else 1)'], { stdio: 'ignore' });
  return !probe.error && probe.status === 0;
});
if (!python) {
  console.error('Python 3 was not found. Install Python 3 and add it to PATH.');
  process.exit(1);
}
const script = fileURLToPath(new URL('./serve.py', import.meta.url));
const server = spawn(python, [script], { stdio: 'inherit' });
server.on('error', error => {
  console.error(`Could not start the preview server: ${error.message}`);
  process.exitCode = 1;
});
server.on('exit', (code, signal) => {
  process.exitCode = code ?? (signal === 'SIGINT' || signal === 'SIGTERM' ? 0 : 1);
});
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => server.kill(signal));
}
