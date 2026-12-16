import { normalizeReelDate } from './reel-date.mjs';

const metrics = ['likes', 'comments', 'views', 'shares', 'reshares'];
const reelFields = ['date', 'caption', ...metrics, 'thumbnail_url', 'media_url'];
const profileFields = ['display_name', 'bio', 'category', 'account_based_in', 'date_joined',
  'posts_count', 'followers_count', 'following_count', 'profile_picture_url'];
const present = value => value !== null && value !== undefined && value !== '';
export const knownCountry = value => typeof value === 'string' && Boolean(value.trim())
  && !/^(?:not shared|not shown|not available|unavailable|unknown|n\/?a|none|[-\u2013\u2014])$/i.test(value.trim());
const hasValue = (field, value) => metrics.includes(field)
  ? Number.isFinite(value?.value) || Boolean(parseSavedCount(value?.raw))
  : present(value);

export function parseSavedCount(label) {
  const match = String(label ?? '').trim().match(/^(\d[\d,]*(?:\.\d+)?)\s*([KMB])?$/i);
  if (!match) return null;
  const value = Number(match[1].replaceAll(',', '')) * ({ K: 1e3, M: 1e6, B: 1e9 }[match[2]?.toUpperCase()] || 1);
  return Number.isFinite(value) ? { value, raw: String(label), approximate: Boolean(match[2]) } : null;
}

function invalidated(record, field) {
  return Boolean(record?.metric_corrections?.[field])
    || /incorrect|misclassif|unverified|ambiguous|manually identified/i.test(record?.missing_reasons?.[field] || '');
}

function fill(record, candidates, fields) {
  const result = structuredClone(record);
  for (const field of fields) {
    const available = value => field === 'account_based_in' ? knownCountry(value) : hasValue(field, value);
    if (available(result[field])) continue;
    // A correction is evidence against restoring older, known-bad numbers.
    if (metrics.includes(field) && [record, ...candidates.map(c => c.record)].some(r => invalidated(r, field))) continue;
    const candidate = candidates.find(c => available(c.record?.[field]));
    if (!candidate) continue;
    result[field] = structuredClone(candidate.record[field]);
    const observedAt = candidate.record[field]?.observed_at || candidate.record.fetched_at || null;
    if (metrics.includes(field) && result[field] && typeof result[field] === 'object') {
      result[field].observed_at ||= observedAt;
    }
    result.saved_observations = { ...result.saved_observations, [field]: {
      source: candidate.record[field]?.source || 'saved_record', observed_at: observedAt,
      retained_from: candidate.source
    } };
    if (field === 'date') for (const key of ['date_precision', 'date_source', 'date_timezone', 'manual_verification']) {
      if (candidate.record[key] !== undefined) result[key] = structuredClone(candidate.record[key]);
    }
  }
  return result;
}

export function retainProfileObservations(current, candidates = []) {
  const result = fill(current, candidates, profileFields);
  const records = [current, ...candidates.map(candidate => candidate.record)].filter(Boolean);
  const countries = new Map();
  for (const record of records) for (const country of [record.account_based_in, ...(record.observed_countries || [])]) {
    if (knownCountry(country)) countries.set(country.trim().toLowerCase(), country.trim());
  }
  if (countries.size > 1) result.observed_countries = [...countries.values()];
  for (const field of ['posts_count', 'followers_count']) {
    const peak = largestCount(result[field], records.flatMap(record => [record[field], record.saved_metric_peaks?.[field]]));
    if (peak?.value > (result[field]?.value ?? -1)) {
      result.saved_metric_peaks = { ...result.saved_metric_peaks, [field]: peak };
    }
  }
  return result;
}

export function retainCountryChanges(current, previous) {
  const changes = previous?.country_changes || [];
  const last = changes.at(-1);
  const from = last?.to || previous?.account_based_in;
  const observed = current.account_based_in?.trim();
  const to = knownCountry(observed) ? observed : /^not shared$/i.test(observed || '') ? 'Not shared' : null;
  if ((!knownCountry(from) && !last) || !to || from.trim().toLowerCase() === to.toLowerCase()
    || (last?.observed_at && Date.parse(current.fetched_at) <= Date.parse(last.observed_at))) return changes;
  return [...changes, { from, to, observed_at: current.fetched_at || null }];
}

function largestCount(initial, candidates) {
  return candidates.reduce((best, metric) => Number.isFinite(metric?.value) && metric.value >= 0
    && (!Number.isFinite(best?.value) || metric.value > best.value) ? metric : best, initial);
}

export function mergeReelGridHistory(current, previousGrids = []) {
  const active = new Map((current.items || []).map(row => [row.url, { ...row }]));
  const historical = new Map();
  for (const grid of [current, ...previousGrids].filter(Boolean)) {
    const prior = grid === current ? grid.historical_items || [] : [...(grid.items || []), ...(grid.historical_items || [])];
    for (const row of prior) {
      if (!row.url) continue;
      const next = active.get(row.url) || historical.get(row.url) || { ...row };
      const previousViews = parseSavedCount(row.grid_views_raw);
      const currentViews = parseSavedCount(next.grid_views_raw);
      if (previousViews?.value > (currentViews?.value ?? -1)) {
        next.grid_views_raw = row.grid_views_raw;
        next.grid_views_observed_at = row.grid_views_observed_at || grid.attempted_at || null;
      }
      for (const field of ['likes', 'comments']) {
        const metric = row.grid_engagement?.[field];
        if (Number.isFinite(metric?.value) && metric.value > (next.grid_engagement?.[field]?.value ?? -1)) {
          next.grid_engagement = { ...next.grid_engagement, [field]: metric };
        }
      }
      if (!active.has(row.url)) historical.set(row.url, next);
    }
  }
  return { ...current, items: [...active.values()],
    ...(historical.size ? { historical_items: [...historical.values()] } : {}) };
}

export function retainReelObservations(current, candidates = [], grid = null, gridObservedAt = null) {
  let result = fill(current, candidates, reelFields);
  for (const field of metrics) {
    const value = result[field];
    if (!value || typeof value !== 'object') continue;
    if (!Number.isFinite(value.value)) {
      const parsed = parseSavedCount(value.raw);
      if (parsed) Object.assign(value, parsed);
    }
    if (value.observed_at) continue;
    const observedAt = value.source === 'profile_grid'
      ? result.grid_views_observed_at || (value.raw === grid?.grid_views_raw ? gridObservedAt : null)
      : null;
    if (observedAt) value.observed_at = observedAt;
  }
  if (!hasValue('views', result.views) && !invalidated(result, 'views')) {
    const label = grid?.grid_views_raw || result.grid_views_raw;
    const metric = parseSavedCount(label);
    if (metric) result.views = { ...metric, source: 'profile_grid',
      observed_at: grid?.grid_views_observed_at || gridObservedAt || result.grid_views_observed_at || null };
  }
  for (const field of ['likes', 'comments']) {
    const gridMetric = grid?.grid_engagement?.[field];
    if (!hasValue(field, result[field]) && !invalidated(result, field) && Number.isFinite(gridMetric?.value)) {
      result[field] = { ...gridMetric };
    }
  }
  for (const field of ['likes', 'comments', 'views']) {
    if ([current, ...candidates.map(c => c.record)].some(record => invalidated(record, field))) continue;
    const gridMetric = field === 'views' && grid?.grid_views_raw
      ? { ...parseSavedCount(grid.grid_views_raw), source: 'profile_grid',
        observed_at: grid.grid_views_observed_at || gridObservedAt }
      : grid?.grid_engagement?.[field];
    result[field] = largestCount(result[field], [...candidates.map(c => c.record?.[field]), gridMetric]);
    if (result[field] === undefined) delete result[field];
  }
  const handled = row => row && !row.last_error && !row.access_review
    && ['complete', 'archived', 'metrics_unavailable'].includes(row.status);
  if (!handled(result) && candidates.some(({ record }) => record?.previously_analyzed || handled(record))) {
    result.previously_analyzed = true;
  }
  // Existing status/missing fields describe collection work; display fallbacks do not promote it.
  return normalizeReelDate(result);
}

export function savedReelRows(discovery, items, { includeHistory = false } = {}) {
  const byUrl = new Map(items.filter(i => i.kind === 'reel').map(i => [i.url, i]));
  const grid = discovery?.reel;
  const tiles = new Map((grid?.items || []).map(item => [item.url, item]));
  if (includeHistory) {
    for (const item of [...(grid?.historical_items || []), ...byUrl.values()]) {
      if (item.url && !tiles.has(item.url)) tiles.set(item.url, item);
    }
  }
  return [...tiles.values()].map(item => retainReelObservations(
    byUrl.get(item.url) || { ...item, kind: 'reel', status: 'pending' }, [], item, grid.attempted_at));
}
