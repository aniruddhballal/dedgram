const instagramHosts = new Set(['instagram.com', 'www.instagram.com', 'm.instagram.com']);
const reservedPaths = new Set(['accounts', 'about', 'direct', 'explore', 'reel', 'reels', 'p', 'stories', 'web', 'challenge', 'checkpoint', 'login', 'help', 'privacy', 'legal', 'terms']);

function profileDestination(value) {
  try {
    const url = new URL(value);
    const username = url.pathname.match(/^\/([A-Za-z0-9._]{1,30})\/?$/)?.[1];
    return instagramHosts.has(url.hostname.toLowerCase()) && username && !reservedPaths.has(username.toLowerCase());
  } catch { return false; }
}

function shortcode(value) {
  try {
    const url = new URL(value);
    if (!instagramHosts.has(url.hostname.toLowerCase())) return null;
    return url.pathname.match(/^\/(?:[A-Za-z0-9._]+\/)?reels?\/([\w-]+)\/?$/i)?.[1] || null;
  } catch { return null; }
}

export function unavailableReelEvidence(snapshot, requestedUrl) {
  const expected = shortcode(requestedUrl);
  const profile = profileDestination(snapshot.final_url);
  if (!expected || !profile && shortcode(snapshot.final_url) !== expected) return null;
  const text = String(snapshot.main_text || '').replaceAll('\u2019', "'").replace(/\s+/g, ' ').trim();
  if (!/^Sorry, this page isn't available\./i.test(text)
    || !/The link you followed may be broken, or the page may have been removed\./i.test(text)
    || !snapshot.home_recovery_link || snapshot.has_video || snapshot.has_video_metadata) return null;
  return { source: profile ? 'rendered_unavailable_profile_panel' : 'rendered_unavailable_reel_panel',
    destination_type: profile ? 'profile' : 'reel', final_url: snapshot.final_url, message: text.slice(0, 500) };
}

export async function inspectUnavailableReel(page, requestedUrl) {
  const snapshot = await page.evaluate(() => {
    const main = document.querySelector('main, [role="main"]') || document.body;
    const homeRecovery = [...main.querySelectorAll('a[href]')].some(link => {
      try {
        const url = new URL(link.href, location.href);
        return ['instagram.com', 'www.instagram.com', 'm.instagram.com'].includes(url.hostname.toLowerCase())
          && url.pathname === '/' && /go back to instagram/i.test(link.innerText || '');
      } catch { return false; }
    });
    return {
      final_url: location.href, main_text: main.innerText || '', home_recovery_link: homeRecovery,
      has_video: Boolean(main.querySelector('video')),
      has_video_metadata: Boolean(document.querySelector('meta[property="og:video"], meta[property="og:video:url"], meta[property="og:video:secure_url"]'))
    };
  });
  return unavailableReelEvidence(snapshot, requestedUrl);
}
