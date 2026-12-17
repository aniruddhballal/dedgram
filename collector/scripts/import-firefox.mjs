import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch } from '../src/browser.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const exec = promisify(execFile);
const log = value => console.log(value);

async function importFirefox() {
  const helper = join(root, 'src', 'firefox-cookies.py');
  const pathArg = process.argv.find((arg) => arg.startsWith('--profile='))?.slice(10);
  const candidatePythons = process.env.DEDGRAM_PYTHON ? [process.env.DEDGRAM_PYTHON]
    : [resolve(root, '..', '.venv', 'Scripts', 'python.exe'), 'python3', 'python'];
  let output;
  let lastError;
  for (const python of candidatePythons) {
    try { output = (await exec(python, [helper, ...(pathArg ? [pathArg] : [])], { maxBuffer: 1024 * 1024 })).stdout; break; }
    catch (error) {
      if (error.code !== 'ENOENT') throw new Error(error.stderr?.trim() || error.message);
      lastError = error;
    }
  }
  if (!output) throw lastError || new Error('No Firefox Instagram cookies found.');
  const cookies = JSON.parse(output);
  if (!cookies.some((cookie) => cookie.name === 'sessionid')) throw new Error('Firefox does not have a usable Instagram session cookie.');
  const { context, page } = await launch(root, { headless: true });
  try {
    // Remove stale Instagram sessions first. Keeping an old cookie with the same
    // name but a different domain/path can make Chromium send the invalid session
    // alongside Firefox's current one.
    for (const cookie of (await context.cookies()).filter((entry) => entry.domain.includes('instagram.com'))) {
      await context.clearCookies({ name: cookie.name, domain: cookie.domain, path: cookie.path });
    }
    await context.addCookies(cookies);
    await page.goto('https://www.instagram.com/accounts/edit/', { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForTimeout(1800);
    const text = (await page.locator('body').innerText()).slice(0, 500);
    if (/^Log In\s+Sign Up/i.test(text) || /\/accounts\/(?:login|challenge)/.test(page.url())) {
      throw new Error('Imported cookies did not produce a signed-in page. Sign in to Instagram in Firefox, then rerun npm run import-firefox.');
    }
    log(`Imported ${cookies.length} Instagram cookies into the isolated browser profile. No cookie values were printed.`);
  } finally { await context.close(); }
}

await importFirefox();
