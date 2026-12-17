import { mergeAndroidCapture, captureTime } from './android-import.mjs';
import { mergeProfile } from './store.mjs';
import { itemAnalysisHandled, profileLevelComplete } from './model.mjs';

export const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const identity = /^(?!\.{1,2}$)[a-z0-9._]{1,30}$/;
const link = /^https:\/\/www\.instagram\.com\/reel\/([A-Za-z0-9_-]+)\/$/;
export const observationTime = value => value == null || value === '' ? null
  : /^\d+$/.test(String(value)) ? captureTime(value) : Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : null;
const newer = (a, b) => a && (!b || Date.parse(a) >= Date.parse(b));

export function validatePhoneProfile(username, document, reelDocument) {
  const profile = document?.profile;
  if (!identity.test(username) || profile?.normalized_username !== username
      || profile.username?.toLowerCase() !== username || !Array.isArray(reelDocument?.reels))
    throw new Error(`Invalid phone profile document: ${username}`);
  const seen = new Set();
  for (const entry of reelDocument.reels) {
    const code = entry.url?.match(link)?.[1];
    if (!code || seen.has(code) || (entry.expected_account && entry.expected_account !== username)
        || (entry.username && entry.username !== username)) throw new Error(`Invalid/duplicate reel identity: ${username}/${code}`);
    seen.add(code);
    if (entry.capture) {
      const capture = entry.capture;
      if (capture.shortcode !== code || capture.url !== entry.url
          || capture.account?.toLowerCase() !== username || capture.url_error)
        throw new Error(`Unverified capture identity: ${username}/${code}`);
      if (captureTime(entry.captured_at) !== captureTime(capture.captured_at))
        throw new Error(`Reel checkpoint time mismatch: ${username}/${code}`);
    }
  }
  return { username, profile, entries: reelDocument.reels };
}

export function mergePhoneProfile(previous, native) {
  const at = observationTime(native.capture_finished_at) || observationTime(native.fetched_at);
  let next = previous ? structuredClone(previous) : {
    username: native.normalized_username, url: `https://www.instagram.com/${native.normalized_username}/`,
    current_username: native.normalized_username, fetched_at: null,
    username_history: [{ username: native.normalized_username, role: 'current username',
      first_seen_at: observationTime(native.first_seen_at) || at }]
  };
  if (at && newer(at, observationTime(previous?.android_capture?.capture_finished_at) || observationTime(previous?.android_capture?.fetched_at)))
    next.android_capture = structuredClone(native);
  if (native.capture_status === 'complete' && newer(at, observationTime(previous?.fetched_at))) {
    const observed = { username: native.normalized_username, url: next.url, fetched_at: at };
    for (const field of ['display_name', 'bio', 'category', 'date_joined', 'account_based_in'])
      if (native[field] != null && native[field] !== '') observed[field] = native[field];
    for (const field of ['posts_count', 'followers_count', 'following_count'])
      if (Number.isSafeInteger(native[field]?.value) && native[field].value >= 0) observed[field] = structuredClone(native[field]);
    if (observed.posts_count) observed.posts_count_observed_at = at;
    if (Number.isSafeInteger(native.former_usernames_count)) observed.former_usernames_count = {
      value: native.former_usernames_count, raw: String(native.former_usernames_count), approximate: false };
    observed.raw = { ...next.raw, header_text: native.profile_header_text || next.raw?.header_text || '',
      about_text: native.about_text || next.raw?.about_text || '' };
    observed.count_evidence = { ...next.count_evidence,
      posts: { ...next.count_evidence?.posts, header: observed.posts_count || next.count_evidence?.posts?.header },
      followers: { ...next.count_evidence?.followers, header: observed.followers_count || next.count_evidence?.followers?.header },
      following: { ...next.count_evidence?.following, header: observed.following_count || next.count_evidence?.following?.header } };
    next = mergeProfile(next, observed);
  }
  if (native.excluded_from_collection === true) next.excluded_from_collection = true;
  if (Number.isInteger(native.reels_count) && native.reels_count >= 0) {
    const countAt = observationTime(native.reels_count_observed_at) || at;
    if (newer(countAt, observationTime(next.reels_count_observed_at))) Object.assign(next, {
      reels_count: native.reels_count, reels_count_observed_at: countAt, reels_count_source: 'android' });
  }
  return next;
}

export function verifiedPhoneEnd(profile, entries) {
  const state = profile.complete_analysis;
  if (state?.scan_complete !== true || !Number.isSafeInteger(state.total_reels) || state.total_reels < 0) return false;
  const codes = entries.map(entry => entry.url.match(link)?.[1]);
  const saved = new Set(state.captured_shortcodes || []), positions = new Set(state.visited_positions || []);
  return codes.length === state.total_reels && new Set(codes).size === codes.length
    && saved.size === codes.length && codes.every(code => saved.has(code))
    && positions.size === codes.length && codes.every((_, i) => positions.has(i))
    && entries.every(entry => entry.capture && ['collected', 'partial'].includes(entry.status));
}

export function mergePhoneReel(previous, entry, username, importedAt) {
  const capture = entry.capture;
  if (!capture) return previous || { kind: 'reel', shortcode: entry.url.match(link)[1], url: entry.url, status: 'pending' };
  const source = `Documents/dedgram/reels/reels-${username}.json`;
  const oldAt = observationTime(previous?.raw?.android_capture?.captured_at) || observationTime(previous?.fetched_at);
  if (oldAt && Date.parse(oldAt) > Date.parse(captureTime(capture.captured_at))) return previous;
  if (previous?.android_import?.source === source && previous.android_import.phone_status === entry.status
      && same(previous.raw?.android_capture, capture)) return previous;
  const incompleteIdentityDetails = !capture.caption_expanded || capture.caption?.error
    || !capture.caption?.value || capture.navigation_error;
  if (entry.status === 'partial' && incompleteIdentityDetails) {
    const evidence = capture.url_observation;
    if (capture.identity_source !== 'instagram_copy_link_verified_reel'
        || evidence?.verification !== 'matching_reel_before_and_after_copy'
        || evidence.source !== 'instagram_android_share_copy_link'
        || !Number.isSafeInteger(evidence.copied_at_epoch_ms)
        || !Number.isSafeInteger(evidence.verified_at_epoch_ms)
        || evidence.verified_at_epoch_ms < evidence.copied_at_epoch_ms)
      throw new Error(`Partial capture lacks verified URL evidence: ${capture.shortcode}`);
    // URL identity was verified before detail extraction failed. Preserve the failed
    // observation without promoting captions or metrics from an uncertain panel.
    const missing = [...new Set([...(previous?.missing || []), 'caption'])];
    return { ...previous, kind: 'reel', shortcode: capture.shortcode, url: capture.url,
      status: 'partial', android_capture_complete: false, missing,
      missing_reasons: { ...previous?.missing_reasons,
        caption: capture.caption?.error || capture.navigation_error || 'Full caption was not verified.' },
      last_attempt_at: captureTime(capture.captured_at),
      last_error: 'Phone detail extraction failed; see raw.android_capture.',
      extraction_review: 'Verified reel URL; failed detail observations retained without promotion.',
      android_import: { imported_at: importedAt, captured_at: captureTime(capture.captured_at),
        phone_status: entry.status, source },
      raw: { ...previous?.raw, android_capture: structuredClone(capture) } };
  }
  const next = mergeAndroidCapture(previous || { kind: 'reel', shortcode: capture.shortcode, url: capture.url, status: 'pending' },
    capture, { ...entry, expected_account: username }, importedAt);
  next.android_import.source = source;
  next.android_capture_complete = entry.status === 'collected';
  // Collector core metrics can be complete while a native repost/share/save field failed.
  // Retain that distinction instead of turning a partial phone capture into a success.
  if (entry.status === 'partial' && itemAnalysisHandled(next)) {
    next.status = 'partial';
    next.extraction_review = 'Phone capture is partial; inspect raw.android_capture for field errors.';
    next.last_error = 'Phone capture has unresolved field errors.';
    const targets = { reposts: 'reshares', views_or_plays: 'views' };
    for (const [key, value] of Object.entries(capture)) if (value?.error) {
      const field = targets[key] || key;
      if (!next.missing.includes(field)) next.missing.push(field);
      next.missing_reasons[field] = value.error;
    }
  }
  return next;
}

export function planPhoneMerge(phone, previous, importedAt) {
  const profile = phone.reelsOnly ? previous.profile : mergePhoneProfile(previous.profile, phone.profile);
  const saved = new Map((previous.items || []).map(item => [item.url, item]));
  const inventory = new Map((previous.discovery?.reel?.items || []).map(item => [item.url, item]));
  let newCaptures = 0, updatedCaptures = 0;
  for (const entry of phone.entries) {
    const old = saved.get(entry.url);
    const next = mergePhoneReel(old, entry, phone.username, importedAt);
    if (!same(old, next) && entry.capture) {
      if (old?.fetched_at || old?.raw?.android_capture) updatedCaptures++; else newCaptures++;
    }
    saved.set(entry.url, next);
    if (!inventory.has(entry.url)) inventory.set(entry.url, { kind: 'reel', shortcode: entry.url.match(link)[1], url: entry.url });
  }
  const verified = verifiedPhoneEnd(phone.profile, phone.entries);
  const analysis = phone.profile.complete_analysis;
  const discovery = structuredClone(previous.discovery || {});
  if (phone.entries.length || analysis) {
    const oldGrid = previous.discovery?.reel;
    const complete = verified && inventory.size === phone.entries.length
      || oldGrid?.complete === true && inventory.size === oldGrid.items.length;
    discovery.reel = { ...oldGrid, items: [...inventory.values()], complete,
      error: complete ? oldGrid?.error || '' : analysis?.detail || oldGrid?.error || 'Phone scan did not verify the end of the reel list.',
      attempted_at: observationTime(analysis?.updated_at_epoch_ms) || oldGrid?.attempted_at || observationTime(phone.profile.fetched_at),
      ...(analysis ? { android_analysis: analysis } : {}) };
  }
  const items = [...saved.values()];
  const summary = { saved_reels: phone.entries.filter(entry => entry.capture).length,
    full_data: phone.entries.filter(entry => entry.capture && entry.status === 'collected').length,
    partial: phone.entries.filter(entry => entry.capture && entry.status === 'partial').length,
    scan_complete: verified, total_reels: verified ? analysis.total_reels : null,
    native_status: analysis?.status || null, native_checkpoint_count: analysis?.captured_count ?? null };
  const dataChanged = !same(profile, previous.profile) || !same(items, previous.items || [])
    || !same(discovery, previous.discovery || {});
  const scanComplete = verified || phone.reelsOnly && profileLevelComplete(profile, discovery);
  let run = previous.run || {};
  if (dataChanged && (summary.saved_reels || analysis)) run = {
    ...run, status: scanComplete && summary.partial === 0 && items.every(itemAnalysisHandled) ? 'complete' : 'partial',
    phase: 'done', current_url: null, updated_at: importedAt,
    android_import: { imported_at: importedAt, source: 'Documents/dedgram', new_captures: newCaptures, updated_captures: updatedCaptures },
    android_analysis: analysis || null, android_summary: summary,
    progress: { task: 'android_import', label: 'Imported saved phone observations', completed: summary.saved_reels,
      total: summary.total_reels, detail: verified ? 'Phone scan reached a verified end'
        : scanComplete ? 'Phone captures imported into the completed desktop grid'
        : 'Saved observations imported; account scan remains unfinished', updated_at: importedAt } };
  return { username: phone.username, ...previous, profile, discovery, items, run, summary,
    newCaptures, updatedCaptures, changed: dataChanged || !same(run, previous.run || {}) };
}
