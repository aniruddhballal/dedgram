import { knownCountry as known } from './saved-observations.mjs';
const numeric = metric => Number.isFinite(metric?.value) && metric.value >= 0;
export function hasPrimaryAnalysis(item) {
  return Boolean(item.url?.trim()) && numeric(item.views) && numeric(item.likes) && numeric(item.comments);
}
const complete = item => item.status === 'complete' && !item.last_error;
const resolved = item => ['archived', 'metrics_unavailable'].includes(item.status) && !item.last_error && !item.access_review;
export function hasCompleteReelCoverage(grid, items) {
  if (grid?.complete !== true || !Array.isArray(grid.items)) return false;
  if (!grid.items.length) return !(grid.historical_items || []).length && !items.some(item => item.kind === 'reel');
  const handled = new Set(items.filter(item => item.kind === 'reel' && (complete(item) || resolved(item))).map(item => item.url));
  return grid.items.every(item => handled.has(item.url));
}
const sum = (rows, field) => {
  const available = rows.filter(row => numeric(row[field]));
  return { value: available.reduce((total, row) => total + row[field].value, 0),
    covered: available.length, approximate: available.some(row => row[field].approximate) };
};

/** Totals for exactly the records and saved reel observations in the table. */
export function summarizeProfileTable(rows) {
  const profiles = rows.map(({ profile }) => {
    const stored = { ...profile };
    for (const field of ['posts_count', 'followers_count']) {
      const peak = profile.saved_metric_peaks?.[field];
      if (numeric(peak) && peak.value > (profile[field]?.value ?? -1)) stored[field] = peak;
    }
    return stored;
  });
  const observations = rows.flatMap(row => row.observations);
  const countries = profiles.map(profile => [profile.account_based_in, ...(profile.observed_countries || [])].filter(known));
  let reelsFound=0, reelsAnalyzed=0, reelsComplete=0, reelsResolved=0, nextToAnalyze=0;
  for (const { profile, discovery, items, run } of rows) {
    const reels=items.filter(item => item.kind === 'reel');
    const found = new Set([...(discovery.reel?.items || []), ...(discovery.reel?.historical_items || []), ...reels].map(item => item.url));
    const captured=reels.filter(complete).length, handled=reels.filter(resolved).length;
    reelsFound+=found.size;reelsComplete+=captured;reelsResolved+=handled;
    reelsAnalyzed+=reels.filter(item => complete(item) || resolved(item) || item.previously_analyzed).length;
    const stopped=profile.excluded_from_collection || profile.excluded_from_analysis || run?.excluded_from_collection || run?.excluded_from_analysis;
    if (!stopped && !hasCompleteReelCoverage(discovery.reel, reels)) nextToAnalyze++;
  }
  return { profiles: rows.length,
    countries: new Set(countries.flat().map(country => country.trim().toLowerCase())).size,
    countryCoverage: countries.filter(country => country.length).length, joinedCoverage: profiles.filter(profile => known(profile.date_joined)).length,
    posts: sum(profiles,'posts_count'), followers: sum(profiles,'followers_count'),
    likes: sum(observations,'likes'), comments: sum(observations,'comments'), views: sum(observations,'views'),
    reelsPrimary: observations.filter(hasPrimaryAnalysis).length,
    reelsFound,reelsAnalyzed,reelsComplete,reelsResolved,nextToAnalyze };
}
