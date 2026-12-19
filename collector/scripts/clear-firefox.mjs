import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { homedir, platform } from 'node:os';
import { join, resolve } from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';

const os = platform();
const appData = process.env.APPDATA;
const firefoxRoot = os === 'win32'
  ? join(appData ?? join(homedir(), 'AppData', 'Roaming'), 'Mozilla', 'Firefox')
  : join(homedir(), '.mozilla', 'firefox');
const profilesIni = join(firefoxRoot, 'profiles.ini');

if (!existsSync(profilesIni)) {
  throw new Error(`Firefox profiles.ini not found at ${profilesIni}`);
}

function profilesFromIni(text) {
  const result = [];
  let section = null;
  for (const line of text.split(/\r?\n/)) {
    const header = line.match(/^\[(Profile\d+)\]$/);
    if (header) { section = {}; result.push(section); continue; }
    const pair = line.match(/^([^=]+)=(.*)$/);
    if (section && pair) section[pair[1]] = pair[2];
  }
  return result.filter((p) => p.Path).map((p) =>
    p.IsRelative === '1' ? join(firefoxRoot, p.Path) : p.Path);
}

const profiles = profilesFromIni(readFileSync(profilesIni, 'utf8'));
const cookieDbs = profiles.map((p) => join(p, 'cookies.sqlite')).filter(existsSync);
if (!cookieDbs.length) throw new Error('No Firefox cookies.sqlite database found.');

// Firefox must not hold the SQLite database open while it is edited.
if (os === 'win32') {
  spawnSync('taskkill', ['/IM', 'firefox.exe', '/T', '/F'], { stdio: 'ignore' });
} else {
  spawnSync('pkill', ['-TERM', '-x', 'firefox'], { stdio: 'ignore' });
}
await new Promise((r) => setTimeout(r, 1500));

const python = os === 'win32' ? 'python' : 'python3';
const code = `
import sqlite3, sys
db = sys.argv[1]
con = sqlite3.connect(db)
try:
    cur = con.execute("DELETE FROM moz_cookies WHERE host IN ('.instagram.com','instagram.com') OR host LIKE '%.instagram.com'")
    con.commit()
    print(cur.rowcount)
finally:
    con.close()
`;

let total = 0;
for (const db of cookieDbs) {
  if (!existsSync(db)) continue;
  const result = execFileSync(python, ['-c', code, resolve(db)], { encoding: 'utf8' }).trim();
  total += Number(result || 0);
}
console.log(`Removed ${total} Instagram cookie(s). No backup was created.`);
