// A reel viewer can preload several other reels, commenters and the viewer's
// own account. Only a media record matching the requested shortcode is evidence.
export function reelOwnerFromScripts(scripts, shortcode) {
  const owners = new Map();
  const validUsername = value => typeof value === 'string' && /^[A-Za-z0-9._]{1,30}$/.test(value);
  const visit = (value, path, depth = 0) => {
    if (!value || depth > 70) return;
    if (typeof value === 'string' && /^\s*[\[{]/.test(value)) {
      try { visit(JSON.parse(value), `${path}(decoded)`, depth + 1); } catch {}
      return;
    }
    if (typeof value !== 'object') return;
    if (value.code === shortcode || value.shortcode === shortcode) {
      for (const field of ['user', 'owner']) {
        const username = value[field]?.username;
        if (validUsername(username)) {
          const key = username.toLowerCase();
          if (!owners.has(key)) owners.set(key, { username, paths: [] });
          owners.get(key).paths.push(`${path}.${field}.username`);
        }
      }
    }
    for (const [key, nested] of Object.entries(value)) {
      if (nested && typeof nested === 'object' || typeof nested === 'string' && /^\s*[\[{]/.test(nested)) visit(nested, `${path}.${key}`, depth + 1);
    }
  };
  for (const [index, text] of scripts.entries()) {
    try { visit(JSON.parse(text), `script[${index}]`); } catch (error) { if (!(error instanceof SyntaxError)) throw error; }
  }
  if (owners.size > 1) throw new Error(`Conflicting owners in embedded media for reel ${shortcode}: ${[...owners.keys()].join(', ')}`);
  if (!owners.size) return null;
  const owner = [...owners.values()][0];
  return { poster_username: owner.username, source: 'embedded_media_user',
    evidence: { media_shortcode: shortcode, owner_paths: owner.paths } };
}
