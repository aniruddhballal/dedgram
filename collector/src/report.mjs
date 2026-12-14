import { mkdir, writeFile } from 'node:fs/promises';
import { normalizeReelDate } from '../../website/lib/reel-date.mjs';
import { exactPostCount, gridCount, gridCountError, postCountError } from './model.mjs';
import { retainReelObservations } from '../../website/lib/saved-observations.mjs';

const esc = (value) => String(value ?? '').replace(/[&<>"'\r\n]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '\r': '&#13;', '\n': '&#10;' })[char]);
const csv = (value) => {
  let text = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
};
const displayedCount = (metric) => metric?.source === 'others_plus_one'
  ? metric.value : metric?.raw ?? metric?.value ?? null;
const reviewText = (item) => item.excluded_from_analysis || item.excluded_from_collection || item.status === 'metrics_unavailable' ? '' : item.access_review || ['age_restricted', 'needs_review'].includes(item.status) ? item.access_review?.reason || item.extraction_review || 'Access restriction requires manual review.' : [
  ...(item.missing || []).map((field) => `${field}: ${item.missing_reasons?.[field] || 'No readable value was found.'}`),
  ...(item.last_error ? [`Latest retry failed: ${item.last_error}`] : []),
  ...(item.status === 'failed' && !item.last_error ? ['Collection failed.'] : [])
].join(' | ');

export async function writeReport(paths, profile, discovery, items, run) {
  items = items.map(normalizeReelDate);
  const gridMetrics = (discovery?.reel?.items || []).filter(item => item.grid_engagement);
  if (gridMetrics.length) {
    const rows = new Map(items.map(item => [item.url, item]));
    for (const gridItem of gridMetrics) {
      const row = rows.get(gridItem.url) || { ...gridItem, status: 'pending' };
      rows.set(gridItem.url, retainReelObservations(row, [], gridItem, discovery.reel.attempted_at));
    }
    items = [...rows.values()];
  }
  await mkdir(paths.base, { recursive: true });
  const rows = [['kind', 'shortcode', 'url', 'date', 'date_precision', 'caption', 'hashtags', 'likes', 'comments', 'views', 'views_displayed', 'views_approximate', 'views_source', 'views_observed_at', 'status', 'missing', 'last_error', 'fetched_at', 'likes_displayed', 'likes_approximate', 'likes_source', 'manual_review_reason', 'deletion_check_status', 'deletion_checked_at', 'deletion_check_reason', 'deletion_check_evidence', 'deletion_observed_at', 'deletion_poster_username', 'deletion_observed_date', 'deletion_observed_date_precision', 'deletion_observed_caption', 'deletion_observed_likes', 'deletion_observed_comments', 'deletion_observed_views', 'deletion_observed_thumbnail_url', 'deletion_observed_media_url', 'deletion_observed_fields', 'deletion_observed_page_url']];
  for (const item of items) rows.push([
    item.kind, item.shortcode, item.url, item.date || item.publication_observation?.raw_text || null, item.date ? item.date_precision : item.publication_observation ? "display_label" : null, item.caption, (item.hashtags || []).join(' '),
    item.likes?.value, item.comments?.value, item.views?.value, item.views?.raw ?? item.grid_views_raw,
    item.views?.approximate, item.views?.source, item.views?.observed_at, item.status,
    (item.missing || []).join('|'), item.last_error, item.fetched_at,
    displayedCount(item.likes), item.likes?.approximate, item.likes?.source,
    reviewText(item), item.deletion_check?.status, item.deletion_check?.checked_at, item.deletion_check?.reason,
    item.deletion_check?.evidence, item.deletion_check?.observed_details?.observed_at,
    item.deletion_check?.observed_details?.poster_username, item.deletion_check?.observed_details?.date,
    item.deletion_check?.observed_details?.date_precision, item.deletion_check?.observed_details?.caption,
    item.deletion_check?.observed_details?.likes?.raw, item.deletion_check?.observed_details?.comments?.raw,
    item.deletion_check?.observed_details?.views?.raw, item.deletion_check?.observed_details?.thumbnail_url,
    item.deletion_check?.observed_details?.media_url, item.deletion_check?.observed_details?.available_fields?.join('|'),
    item.deletion_check?.observed_details?.page_url,
    item.comments?.source, item.reshares?.value, displayedCount(item.reshares), item.reshares?.source,
    item.shares?.value, item.likes_visibility
  ]);
  rows[0].push('comments_source', 'reshares', 'reshares_displayed', 'reshares_source', 'shares', 'likes_visibility', 'publication_label', 'publication_observed_at', 'publication_timezone');
  await writeFile(paths.csv, rows.map((row) => row.map(csv).join(',')).join('\n') + '\n', 'utf8');
  const profileRows = [
    ['username', 'url', 'fetched_at', 'display_name', 'bio', 'category', 'ai_generated_profile',
      'posts_count', 'posts_count_displayed', 'posts_count_error', 'posts_count_observed_at', 'followers_count', 'following_count', 'followers_header', 'followers_metadata',
      'following_header', 'following_metadata', 'following_conflict', 'date_joined', 'account_based_in', 'former_usernames_count',
      'post_grid_count', 'post_grid_complete', 'post_grid_error', 'reel_grid_count', 'reel_grid_complete', 'reel_grid_error', 'reel_grid_finalized_at'],
    [profile?.username, profile?.url, profile?.fetched_at, profile?.display_name, profile?.bio, profile?.category,
      profile?.ai_generated_profile, exactPostCount(profile), profile?.posts_count?.raw, postCountError(profile), profile?.posts_count_observed_at,
      profile?.followers_count?.value,
      profile?.following_count?.value, profile?.count_evidence?.followers?.header?.raw,
      profile?.count_evidence?.followers?.metadata?.raw, profile?.count_evidence?.following?.header?.raw,
      profile?.count_evidence?.following?.metadata?.raw, profile?.count_evidence?.following?.conflict,
      profile?.date_joined, profile?.account_based_in, profile?.former_usernames_count?.value,
      gridCount(discovery?.post), gridCount(discovery?.post) !== null, gridCountError(discovery?.post),
      gridCount(discovery?.reel), gridCount(discovery?.reel) !== null, gridCountError(discovery?.reel),
      gridCount(discovery?.reel) !== null ? discovery?.reel?.attempted_at : null]
  ];
  await writeFile(paths.profileCsv, profileRows.map((row) => row.map(csv).join(',')).join('\n') + '\n', 'utf8');
  const metric = (field) => field === 'posts_count' ? exactPostCount(profile) ?? `Error: ${postCountError(profile)}`
    : profile?.[field] ? `${profile[field].raw}${profile[field].approximate ? ' (rounded)' : ''}` : 'Unknown';
  const count = (kind) => esc(kind === 'post' && !discovery?.post ? 'Not scanned (post-level collection later)'
    : gridCount(discovery?.[kind]) ?? `Error: ${gridCountError(discovery?.[kind])}`);
  const complete = items.filter((item) => item.status === 'complete').length;
  const reviewItems = items.filter((item) => reviewText(item));
  const manualReview = reviewItems.length ? `<section class="card review"><h2>Needs manual review (${reviewItems.length})</h2><ul>${reviewItems.map((item) => `<li><a href="${esc(item.url)}" target="_blank" rel="noopener noreferrer">${esc(item.shortcode)}</a>: ${esc(reviewText(item))}</li>`).join('')}</ul></section>` : '';
  const collectionError = run?.error ? `<section class="card review"><h2>Collection issue</h2><p>${esc(run.error)}</p></section>` : '';
  const body = items.map((item) => {
    const reason = item.excluded_from_analysis ? item.exclusion?.reason || 'Profile unavailable; excluded from analysis.' : reviewText(item);
    const review = reason && !item.excluded_from_analysis ? ` <a href="${esc(item.url)}" target="_blank" rel="noopener noreferrer">Check manually</a>` : '';
    return `<tr${reason && !item.excluded_from_analysis ? ' class="review"' : ''}><td>${esc(item.kind)}</td><td><a href="${esc(item.url)}">${esc(item.shortcode)}</a></td><td>${esc(item.date || item.publication_observation?.raw_text || '—')}</td><td>${esc(displayedCount(item.likes) ?? '—')}</td><td>${esc(item.comments?.value ?? '—')}</td><td>${esc(displayedCount(item.reshares) ?? '—')}</td><td title="${esc(item.views?.observed_at ? `Observed ${item.views.observed_at}` : item.views?.source || '')}">${esc(item.views?.raw ?? item.grid_views_raw ?? '—')}</td><td>${esc(item.status === 'metrics_unavailable' ? 'Metrics unavailable (resolved)' : item.status || 'pending')}</td><td>${esc(reason)}${review}</td><td title="${esc(item.caption || '')}">${esc((item.caption || '').slice(0, 130))}</td></tr>`;
  }).join('\n');
  const exclusionNote = profile?.excluded_from_collection && !profile?.excluded_from_analysis ? `<section class="card"><h2>Unavailable account ? saved metrics retained for analysis</h2><p>${esc(profile.resolution_note)}</p><p>Further collection is stopped. Captured values remain usable as historical observations; missing values are unknown and are not treated as zero.</p></section>` : profile?.excluded_from_analysis ? `<section class="card"><h2>Unavailable — suspected profile deletion</h2><p>${esc(profile.resolution_note)}</p><p>All discovered URLs and saved metrics are retained. Missing details are unavailable because the profile is suspected deleted. These reels are excluded from analysis.</p></section>` : '';
  const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>dedgram: ${esc(profile?.username || 'edlt.shox')}</title><style>body{font:15px system-ui,sans-serif;max-width:1400px;margin:auto;padding:24px;background:#f7f7f8;color:#171717}a{color:#234bb2}header,.card{background:white;border:1px solid #ddd;border-radius:12px;padding:16px;margin:0 0 16px}h1{margin:0 0 8px}dl{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px}dt{color:#555}dd{margin:3px 0;font-weight:600}table{border-collapse:collapse;width:100%;background:white}th,td{text-align:left;vertical-align:top;border-bottom:1px solid #ddd;padding:8px}th{position:sticky;top:0;background:#eee}.scroll{overflow:auto;max-height:75vh}.muted{color:#555}pre{white-space:pre-wrap}.review{background:#fff1d6}</style><header><h1>${esc(profile?.username || 'edlt.shox')}</h1><p class="muted">Updated ${esc(run?.updated_at || 'never')} · ${complete}/${items.length} complete records</p><dl><div><dt>Followers</dt><dd>${esc(metric('followers_count'))}</dd></div><div><dt>Following</dt><dd>${esc(metric('following_count'))}</dd></div><div><dt>Header posts</dt><dd>${esc(metric('posts_count'))}</dd></div><div><dt>Discovered posts</dt><dd>${count('post')}</dd></div><div><dt>Discovered reels</dt><dd>${count('reel')}</dd></div><div><dt>Category</dt><dd>${esc(profile?.category || 'Unknown')}</dd></div><div><dt>Country</dt><dd>${esc(profile?.account_based_in || 'Unknown')}</dd></div><div><dt>Joined</dt><dd>${esc(profile?.date_joined || 'Unknown')}</dd></div></dl><p>${esc(profile?.bio || '')}</p><p class="muted">Post grid: ${esc(discovery?.post?.complete ? 'complete' : discovery?.post?.error || 'pending')} · Reel grid: ${esc(discovery?.reel?.complete ? 'complete' : discovery?.reel?.error || 'pending')}</p></header>${exclusionNote}${collectionError}${manualReview}<section class="card"><h2>Items</h2><div class="scroll"><table><thead><tr><th>Type</th><th>ID</th><th>Date</th><th>Likes</th><th>Comments</th><th>Reshares</th><th>Views</th><th>Status</th><th>Missing or error</th><th>Caption</th></tr></thead><tbody>${body}</tbody></table></div></section></html>`;
  await writeFile(paths.report, html, 'utf8');
}
