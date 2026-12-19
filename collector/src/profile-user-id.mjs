import { readJson, writeJson } from './store.mjs';

const profileHosts = new Set(['instagram.com', 'www.instagram.com', 'm.instagram.com']);
const reservedPaths = new Set(['accounts', 'challenge', 'checkpoint', 'direct', 'explore', 'reel', 'reels', 'p', 'stories', 'login', 'about', 'privacy', 'legal']);
const numericId = value => (typeof value !== 'number' || Number.isSafeInteger(value)) && /^[1-9]\d*$/.test(String(value ?? '')) ? String(value) : null;

function profileUsername(value) {
  try {
    const url = new URL(value);
    const match = url.pathname.match(/^\/([A-Za-z0-9._]{1,30})\/?$/);
    const username = match?.[1].toLowerCase();
    return ['https:', 'http:'].includes(url.protocol) && profileHosts.has(url.hostname.toLowerCase()) && username && !reservedPaths.has(username) ? username : null;
  } catch { return null; }
}

function metadata(html) {
  const result = {};
  for (const [tag] of html.matchAll(/<meta\b[^>]*>/gi)) {
    const attributes = Object.fromEntries([...tag.matchAll(/([\w:-]+)\s*=\s*(["'])([\s\S]*?)\2/g)].map(match => [match[1].toLowerCase(), match[3]]));
    if (attributes.property && attributes.content) result[attributes.property.toLowerCase()] = attributes.content.replaceAll('&amp;', '&');
  }
  return result;
}

export function extractProfileUserId({ html, finalUrl }) {
  const observedUsername = profileUsername(finalUrl);
  if (!observedUsername) throw new Error('The page did not land on an Instagram profile.');
  const meta = metadata(html);
  const canonicalUsername = profileUsername(meta['og:url']);
  const titleUsername = meta['og:title']?.match(/\(@([A-Za-z0-9._]{1,30})\)/)?.[1].toLowerCase();
  if (canonicalUsername && canonicalUsername !== observedUsername || titleUsername && titleUsername !== observedUsername) {
    throw new Error('Profile metadata disagrees with the final profile URL; refusing to assign an ID.');
  }
  if (!canonicalUsername && !titleUsername) throw new Error('No profile metadata was available to bind an ID to this username.');

  const evidence = [];
  // page_logging may be inside a JSON-encoded string in Instagram's scripts.
  const decoded = html.replace(/\\+"/g, '"');
  for (const match of decoded.matchAll(/"page_logging"\s*:\s*\{\s*"name"\s*:\s*"profilePage"\s*,\s*"params"\s*:\s*\{([^{}]{1,3000})\}/g)) {
    const id = match[1].match(/"profile_id"\s*:\s*"?(\d+)"?(?=\s*(?:,|$))/);
    const pageId = match[1].match(/"page_id"\s*:\s*"profilePage_(\d+)"/);
    if (numericId(id?.[1])) evidence.push({ source: 'page_logging.params.profile_id', value: id[1] });
    if (numericId(pageId?.[1])) evidence.push({ source: 'page_logging.params.page_id', value: pageId[1] });
  }
  if (!evidence.length) {
    const walk = (value, depth = 0) => {
      if (!value || depth > 60) return;
      if (typeof value === 'string' && /^[\s]*[\[{]/.test(value)) {
        try { walk(parse(value), depth + 1); } catch {}
        return;
      }
      if (typeof value !== 'object') return;
      if (String(value.username || '').toLowerCase() === observedUsername && !value.shortcode && !value.media_type) {
        for (const field of ['pk', 'id', 'user_id']) {
          const id = numericId(value[field]);
          if (id) evidence.push({ source: `embedded_user.${field}`, value: id });
        }
      }
      for (const nested of Object.values(value)) walk(nested, depth + 1);
    };
    // Preserve numeric tokens as strings, including values larger than 2^53.
    const parse = text => JSON.parse(text.replace(/"(pk|id|user_id)"\s*:\s*(\d+)/g, '"$1":"$2"'));
    for (const script of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) {
      try { walk(parse(script[1])); } catch {}
    }
  }
  const ids = [...new Set(evidence.map(record => record.value))];
  if (!ids.length) throw new Error('No numeric account ID bound to this profile was found.');
  if (ids.length > 1) throw new Error('Conflicting account IDs were found; refusing to guess.');
  return { instagram_user_id: ids[0], observed_username: observedUsername, final_url: `https://www.instagram.com/${observedUsername}/`, evidence };
}

export async function captureProfileUserId(page, username) {
  const response = await page.goto(`https://www.instagram.com/${username}/`, { waitUntil: 'domcontentloaded', timeout: 45000 });
  const status = response?.status();
  if ([401, 403, 429].includes(status)) {
    const error = new Error(`Instagram returned HTTP ${status}; stopping the batch.`);
    error.stopBatch = true;
    throw error;
  }
  if (status >= 400) throw new Error(`Instagram returned HTTP ${status}.`);
  await page.waitForTimeout(1500);
  const finalUrl = page.url();
  if (/\/(?:accounts|challenge|checkpoint)(?:\/|$)/i.test(new URL(finalUrl).pathname)) {
    const error = new Error('Instagram requires login or a checkpoint; stopping the batch.');
    error.stopBatch = true;
    throw error;
  }
  return extractProfileUserId({ html: await page.content(), finalUrl });
}

export async function collectUserIds({ usernames, output, capture, now = () => new Date().toISOString(), log = console.log }) {
  const registry = await readJson(output, { schema_version: 1, profiles: {}, attempts: {} });
  if (registry?.schema_version !== 1 || !registry.profiles || !registry.attempts || typeof registry.profiles !== 'object' || typeof registry.attempts !== 'object' || Array.isArray(registry.profiles) || Array.isArray(registry.attempts)) {
    throw new Error('Unexpected user ID registry format; refusing to overwrite it.');
  }
  registry.profiles = Object.assign(Object.create(null), registry.profiles);
  registry.attempts = Object.assign(Object.create(null), registry.attempts);
  const totals = { collected: 0, redirected: 0, failed: 0, stopped: false };
  for (const [index, username] of usernames.entries()) {
    const attemptedAt = now();
    let attempt;
    let stop = false;
    try {
      const identity = await capture(username);
      const id = numericId(identity.instagram_user_id);
      const observedUsername = identity.observed_username?.toLowerCase();
      if (!id || profileUsername(identity.final_url) !== observedUsername) throw new Error('Capture returned an invalid profile identity.');
      const observedAt = now();
      const previous = registry.profiles[observedUsername];
      const observations = [...(previous?.observations || [])];
      const latest = observations.at(-1);
      const observation = { instagram_user_id: id, requested_username: username, observed_username: observedUsername,
        first_observed_at: observedAt, last_observed_at: observedAt, source_url: identity.final_url, evidence: identity.evidence };
      if (latest?.instagram_user_id === id) observations[observations.length - 1] = { ...latest, last_observed_at: observedAt };
      else observations.push(observation);
      registry.profiles[observedUsername] = { username: observedUsername, instagram_user_id: id,
        first_observed_at: previous?.first_observed_at || observedAt, last_observed_at: observedAt, observations };
      const status = observedUsername === username ? 'collected' : 'redirected';
      attempt = { status, attempted_at: attemptedAt, observed_at: observedAt, observed_username: observedUsername,
        instagram_user_id: id, final_url: identity.final_url, error: null };
      totals[status]++;
    } catch (error) {
      attempt = { status: 'failed', attempted_at: attemptedAt, error: error.message };
      totals.failed++;
      stop = Boolean(error.stopBatch);
    }
    registry.attempts[username] = { requested_url: `https://www.instagram.com/${username}/`, ...attempt };
    // Persist outside the capture catch: a disk error must stop, not be hidden.
    await writeJson(output, registry);
    log(`${index + 1}/${usernames.length} @${username}: ${attempt.status}${attempt.instagram_user_id ? ` ${attempt.instagram_user_id} (@${attempt.observed_username})` : `: ${attempt.error}`}`);
    if (stop) { totals.stopped = true; break; }
  }
  return totals;
}
