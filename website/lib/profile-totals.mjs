const known = value => typeof value === 'string' && Boolean(value.trim())
  && !/^(?:not shared|not shown|not available|unavailable|unknown|n\/?a|none|[-\u2013\u2014])$/i.test(value.trim());
const numeric = metric => Number.isFinite(metric?.value) && metric.value >= 0;
const complete = item => item.status === 'complete' && !item.last_error;
const resolved = item => ['archived', 'metrics_unavailable'].includes(item.status) && !item.last_error && !item.access_review;
export function hasCompleteReelCoverage(grid, items) {
  if (grid?.complete !== true || !Array.isArray(grid.items)) return false;
  if (!grid.items.length) return !items.some(item => item.kind === 'reel');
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
  const profiles = rows.map(row => row.profile);
  const observations = rows.flatMap(row => row.observations);
  const countries = profiles.filter(profile => known(profile.account_based_in));
  let reelsFound=0, reelsAnalyzed=0, reelsComplete=0, reelsResolved=0, nextToAnalyze=0;
  for (const { profile, discovery, items, run } of rows) {
    const reels=items.filter(item => item.kind === 'reel');
    const count=(discovery.reel?.items || []).length;
    const captured=reels.filter(complete).length, handled=reels.filter(resolved).length;
    reelsFound+=count;reelsComplete+=captured;reelsResolved+=handled;reelsAnalyzed+=captured+handled;
    const stopped=profile.excluded_from_collection || profile.excluded_from_analysis || run?.excluded_from_collection || run?.excluded_from_analysis;
    if (!stopped && !hasCompleteReelCoverage(discovery.reel, reels)) nextToAnalyze++;
  }
  return { profiles: rows.length,
    countries: new Set(countries.map(profile => profile.account_based_in.trim().toLowerCase())).size,
    countryCoverage: countries.length, joinedCoverage: profiles.filter(profile => known(profile.date_joined)).length,
    posts: sum(profiles,'posts_count'), followers: sum(profiles,'followers_count'),
    likes: sum(observations,'likes'), comments: sum(observations,'comments'), views: sum(observations,'views'),
    reelsFound,reelsAnalyzed,reelsComplete,reelsResolved,nextToAnalyze };
}
