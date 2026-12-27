import { coverSignature } from '../lib/cover-state.mjs';
import { summarizeSuperalbums } from '../lib/superalbum-totals.mjs';
import { economicRates, summarizeEconomicBenchmarks } from '../lib/economic-benchmarks.mjs';
import { analysisPeriod } from '../lib/analysis-period.mjs';
import { buildContext } from '../lib/build-context.mjs';
import { digest, writeChanged, copyChanged } from '../lib/incremental.mjs';
import { access, mkdir, readdir, readFile, rm } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeReelDate, reelTimelineDay } from '../lib/reel-date.mjs';
import { knownCountry, savedReelRows } from '../lib/saved-observations.mjs';
import { hasCompleteReelCoverage, hasPrimaryAnalysis, summarizeProfileTable } from '../lib/profile-totals.mjs';
import { geoNaturalEarth1, geoPath } from 'd3-geo';
import { feature } from 'topojson-client';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const source = join(root, 'snapshot');
const output = buildContext.output;
if (!output) throw new Error('Use npm run build to build this website.');
// Use the high-resolution country geometry for accurate borders while zooming.
const worldTopology = JSON.parse(await readFile(resolve(root, 'node_modules/world-atlas/countries-50m.json'), 'utf8'));
const worldFeatures = feature(worldTopology, worldTopology.objects.countries).features;
const worldProjection = geoNaturalEarth1().fitSize([960, 380], { type: 'FeatureCollection', features: worldFeatures });
const worldPath = geoPath(worldProjection);
const worldMapPaths = worldFeatures.map((country) => `<path class="world-country" d="${worldPath(country)}"></path>`).join('');
const fullProfiles = [
  'mmk746072',
  'oggy675908',
  'lamjrftbl',
  'pexe.bh',
  'pigeon.flac',
  'reposted',
  'pichypeapp',
  'printamovie',
  'crick_video_07',
  'damn_nigas',
  'james_basas',
  'mikre_film',
  'scoobyjacks_',
  'the.ravshanbek_',
  'blunt.fun4',
  'edlt.shox',
  'not.your.ordinary.nga',
  '9ineesss',
  'hulksmash.exe',
  'diamond_bl0ckk',
  'memesprcaf',
  'not.yourtyppee',
  'renee30287',
  'reelrestock',
  'dark_man1__',
  'hazelxpost',
  'pranto_harryson',
  'nastynigas',
  'nhiftbl',
  'movi.egaze',
  'kanika_s.0711',
  'pixa.300k',
  'madarameme0',
  'damon.maxx',
  'turtle.4223253',
  'herogram_50k',
  'sallusmemer',
  'bubble_tuanzi',
  'fun_fineee',
  'notmemezz',
  'memeehubx69',
  '0ggyyyy__07',
  'positive.mpire',
  'kabir.chaudhary69',
  'relatable.fun1',
  'anuj_editess',
  'edit.100xs',
  'k4tbx.r9',
  'new.top100k',
  'panther.63621715',
  'sukuna.avi',
  'clipper_ceater',
  'kynex4vault',
  'seeeeeenpaai',
  'mentalistaa258',
];
const profileLevelProfiles = [
  'dexter.aep8',
  'trevor.100k',
  'illmisguideyou',
  '1sntreal',
  '2xamca',
  '777.psps',
  'aiza.editzzz',
  'amanrajxofficial_12',
  'anngry_birrds',
  'arthurmoviegan',
  'asapcoder.exe',
  'auraaluuxx',
  'ballsitchingshi',
  'bingomovie_',
  'birobidzanih',
  'blogger',
  'borrsack',
  'brainrotnic',
  'camilaboucheryamamoto',
  'cartoon_.xhub',
  'circflix',
  'cliprotter67',
  'crustykid67',
  'doomscroll.dumpling',
  'farf_allajade',
  'fayziyevv_org',
  'femtaility',
  'filmrollstoriess',
  'freddy.memes',
  'ft.neyz',
  'futureshock3272',
  'girlsgetitt',
  'goofvault',
  'goofybara777',
  'gzfr',
  'hezciv',
  'hi.bytezen',
  'iblamealanz',
  'ijuggminors',
  'internetdamage8',
  'intr0vert.viks',
  'its_thanos.battle',
  'jace_zn',
  'kanyeglazerwest',
  'kiddcat68',
  'kujo__o',
  'manas.8x_',
  'maxx.__.zx4',
  'me_me_s31',
  'melonphernelia',
  'memekarbo',
  'memesupreme.tv',
  'memeswithsanju',
  'micro.siss',
  'moviebouncee',
  'mr_oggy_114',
  'mugiwaramemez',
  'natsukisubaru.exe',
  'nixk.xyz',
  'noglitch00',
  'nreanimnida',
  'onlyhi_story_',
  'padrinhos.exe',
  'pastwillhunt666',
  'paystasongta',
  'pigeonlarping',
  'pinkjohnrp',
  'pop.lore_x',
  'popcornparade',
  'pophistoryhub',
  'puffinvalley',
  'raffater7',
  'reddyannacare_',
  'reellbuddy',
  'reelscantheal',
  'rokymental.1',
  'rooxxi.1',
  'ryumaaa_ae',
  'sankuro75',
  'slleep91',
  'slopcorn.exe',
  'solvik.editz9',
  'soul_reaper261',
  'starson.ig',
  'stuckonyourfyp',
  'thoughtsby.div',
  'thragg_grand_regentnumber1',
  'tom4our',
  'toyirov.40k',
  'tretinfhh',
  'twinkiewinkie3',
  'ubncu',
  'uz87b',
  'vexo.7k',
  'vviennteru',
  'wayneeeeeeeeeeeeeeeeeeeeeeq',
  'woe_almighty',
  'xkenshutsu',
  'yapbaaz_',
  'yervin8_',
  'z4rxk0',
  'zennnooxx',
  'zkyus_',
  'zoya._100x',
  'zyr1x1',
  'editor',
  'black.airforce.nigga',
  '2many_memes_in_my_camera_roll',
  'guywithbadmemes69',
  'zosttfeed',
  'slopfeed100m',
  'zosttified',
  'yearning.ok',
  'oproceve.br',
  'u1tron7',
  'cusohln',
  'the.nigaaa',
  'v.thu.viral',
  'viralxvaultt9',
  'yappersteak',
  'npcahhdiary',
  'xerrt.x6',
  'lookcrezz',
  'nkaze.kage',
  'zozo_phio',
  'alligator.97841538',
  'shiel.void1',
  'reelsorax',
  'oggyworldd3',
  'daskx.psl',
  'missp.riyax1',
  'duck.1197157',
  'cora.deep_125',
  'robloxmavix',
  'salmahayekfeetluvr',
  'kairooo605',
  'paul.edits12',
  'rayimov_04k',
  'vega.sandy_800',
  'goog.nhy',
  'witchmasuka',
  'chipmunk.46149483',
  'alligator.3224328',
  'frow.den',
  'ksoso_78',
  'gifted.camille_692',
  'emilily_ss',
  'dina4988542',
  'maxfuiii',
  'wwwss.14',
  'ollypookiee',
  'zyrx_7x',
  'pho_enix0x',
  'zyrx_9x',
  'quail.92158343',
  'thenewmemepages',
  'lussi.aee_',
  'squirrel.3882663',
  'itx_.flex.53',
  'usa.077k',
  'tha_memes_.11x',
  'wordsdontdoanything',
  'mark_the_emperornumber1',
  'one8.exee',
  'pigi.la',
  'xcuse.fc',
  'arzenfilms',
  'cedrx.verse',
  'cw.nusrat',
  'detrex.vf',
  'duet.100k',
  'feeling.aee',
  'hey_harry_kuxx',
  'ijohsb.try7052',
  'kalesh.kumar00',
  'memezeecharge',
  'mr.griffin_family_guy',
  'noble.cx',
  'oggycn40',
  'professor.sergi0',
  'speed999k',
  'toilet_paper_446',
  'viralclipsx_01',
  'yera5h',
  '1.fenizz',
  'churan_khaayga',
  'gecko.9295614',
  'hawk.4161806',
  'iguana.68410018',
  'im_ovixe27',
  'jayrock9929',
  'lawkey_princee',
  'memes_.hub02',
  'panda.7286740',
  'penguin.9459323',
  'ranger_8x',
  'rdd.appp',
  'rp_lider',
  'vnnasiif',
  'xenexah422',
  '6feniz',
  'abys.sx0',
  'akiora1_',
  'altrom.yt',
  'chipmunk.34344272',
  'clipsbyig',
  'danebaev010',
  'gojo.edith',
  'gollumsnackbreak',
  'hmt_beelwa_74',
  'ivvyasif',
  'kana_beelwa_76',
  'leopard.84594654',
  'mentalist.300k',
  'mentalist_.10kk',
  'ranger_9x',
  'snow.meex',
  'the.edit.zone59',
  'trobss.ns',
  'zipx_rrr',
  'ironman_10d',
  'ragnaroktv7k',
  'ghost_honorable1',
  'hayes.edts',
  'mcuueditsx',
  'unclee_memez',
];
const retainedMetricProfiles = ['jellyfish.m3mes', 'prxctm0l', 'coopyyz', 'extreme_laugh_07', 'dank.meemz420', 'bollyxedit.7', 'funny.exe07'];
const retainedMetricSet = new Set(retainedMetricProfiles);
const excludedProfiles = ['hnvx.07', 'prime_senchui', 'vlad.aep_', 'nxx._.nmercy', 'dexea.100k', 'igpostinggang', 'rzk.mp4', 'renyajichu', 'hammergag', 'caodogsfofo', 'back', '41.3k', 'short_vibesz', 'oooiway', 'zuxxie.pov', 'extreme.laugh8', 'iron_block2', 'memes.fatafat', 'waytoway__', 'luffytheegear5', 'chir.eze', 'dinosaur.24252627', 'ig_tarraaa', '7sky_vfx', 'jojo_audianc3_'];
const profileLevelSet = new Set(profileLevelProfiles);
const excludedSet = new Set(excludedProfiles);
const files = ['profile.json', 'discovery.json', 'items.json', 'run.json', 'profile.csv', 'items.csv', 'report.html'];
const readJson = async (name) => {
  const value = JSON.parse(await readFile(join(source, name), 'utf8'));
  return name.endsWith('/items.json') ? value.map(normalizeReelDate) : value;
};
const exclusionRecords = await readJson('resolutions.json');
const plainText = (value) => String(value ?? '').replace(/[\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Modifier}\uFE0E\uFE0F\u200D\u20E3]/gu, '');
const esc = (value) => plainText(value).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const fmt = (value) => Number.isFinite(value) ? new Intl.NumberFormat('en-IN').format(value) : 'Unavailable';
const instagram = (username) => `https://www.instagram.com/${encodeURIComponent(username)}/`;
const external = (url, label, className = '') => {
  const parsed = new URL(url);
  if (parsed.protocol !== 'https:' || !['www.instagram.com', 'instagram.com'].includes(parsed.hostname)) throw new Error(`Invalid Instagram URL: ${url}`);
  return `<a class="${className}" href="${esc(parsed.href)}" target="_blank" rel="noopener noreferrer">${esc(label)}</a>`;
};
const metric = (value) => value?.raw || (Number.isFinite(value?.value) ? fmt(value.value) : 'Unavailable');
const date = (value, precision) => {
  if (!value) return 'Date unavailable';
  const dateOnly = precision === 'day' || /^\d{4}-\d{2}-\d{2}$/.test(value);
  const parsed = dateOnly ? new Date(`${value.slice(0, 10)}T00:00:00Z`) : new Date(value);
  const timeZone = dateOnly ? 'UTC' : 'Asia/Kolkata';
  return Number.isNaN(parsed.valueOf()) ? value : new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone }).format(parsed);
};
const field = (label, value) => `<div class="fact"><dt>${esc(label)}</dt><dd>${esc(value ?? 'Unavailable')}</dd></div>`;
const coverCollections = await readJson('cover-collections.json').catch(error => { throw new Error('Run npm run publish-covers before building the website.', { cause: error }); });
if (coverCollections.input_signature && coverCollections.input_signature !== await coverSignature(source, buildContext.previous.memo || {})) throw new Error('Cover analysis is stale. Run npm run sync or npm run publish-covers before building.');
if (coverCollections.mode !== 'manual_collections') throw new Error('Run npm run sync to replace legacy cover publication with manual collections.');
const mediaAliases = coverCollections.aliases;
const publishedCoverFiles = new Set(coverCollections.groups.map(group => group.file));
const localImage = async (file) => { if (!file.startsWith('avatar-') && !Object.hasOwn(mediaAliases, file) && !publishedCoverFiles.has(file)) return null; file = mediaAliases[file] || file; if (!file.startsWith('avatar-') && !publishedCoverFiles.has(file)) return null; try { await access(join(source, 'media', file)); return file; } catch { return null; } };

const index = await readJson('index.json');
if (!Array.isArray(index.profile_keys)) throw new Error('The profile catalog must contain a profile_keys array.');
const allProfiles = index.profile_keys;
const publishedProfiles = allProfiles;
if (!index.profile_keys.every((username) => /^[A-Za-z0-9._]{1,30}$/.test(username))) throw new Error('Catalog contains an invalid username.');
if (new Set(index.profile_keys).size !== index.profile_keys.length) throw new Error('Catalog contains duplicate usernames.');
const buildDate = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' }).format(new Date());

const snapshotData = new Map();
const excludedSnapshotProfiles = excludedProfiles.filter((username) => exclusionRecords.profiles?.[username]?.saved_data_available);
const snapshotProfiles = allProfiles;
for (const username of snapshotProfiles) {
  const [profile, discovery, items, run] = await Promise.all([
    readJson(`${username}/profile.json`), readJson(`${username}/discovery.json`),
    readJson(`${username}/items.json`), readJson(`${username}/run.json`)
  ]);
  snapshotData.set(username, { profile, discovery, items, run });
}
const zeroReelProfiles = new Set([...fullProfiles, ...profileLevelProfiles].filter((username) => {
  const snapshot = snapshotData.get(username);
  return snapshot?.discovery.reel?.complete === true && (snapshot.discovery.reel.items || []).length === 0;
}));

const numberMetric = (value) => Number.isFinite(value?.value) ? value.value : null;
const publishedSnapshotProfiles = allProfiles;
const profileInstagramUrl = (username) => snapshotData.get(username)?.profile?.url || instagram(username);
const profileTableData = publishedSnapshotProfiles.map((username) => {
  const snapshot = snapshotData.get(username);
  return { username, ...snapshot, observations: savedReelRows(snapshot.discovery, snapshot.items, { includeHistory: true }) };
});
const publishedReelRows = [...new Map(profileTableData
  .flatMap(({ username, observations }) => observations.map(item => ({ username, ...item })))
  .map(item => [`${item.username}\u0000${item.url || item.shortcode}`, item])).values()];
// Discovery is historical: excluding an account must not erase its saved URLs.
const discoveredReelKeys = new Set();
for (const username of snapshotProfiles) {
  for (const item of snapshotData.get(username).discovery.reel.items || []) discoveredReelKeys.add(`${username}\u0000${item.url || item.shortcode}`);
}
for (const item of publishedReelRows) discoveredReelKeys.add(`${item.username}\u0000${item.url || item.shortcode}`);
const publishedReelUrls = discoveredReelKeys.size;
const reelDiscoveryProfileCount = profileTableData.filter(({ observations }) => observations.length > 0).length;
const resolvedReelStatuses = new Set(['archived', 'metrics_unavailable']);
const isCompleteReel = (item) => item.status === 'complete' && !item.last_error;
const isResolvedReel = (item) => resolvedReelStatuses.has(item.status) && !item.last_error && !item.access_review;
const needsAccessReview = item => ['age_restricted', 'needs_review'].includes(item.status) || Boolean(item.access_review);
const completelyAnalyzedProfiles = new Set(publishedSnapshotProfiles.filter((username) => {
  const snapshot = snapshotData.get(username);
  return hasCompleteReelCoverage(snapshot.discovery.reel, snapshot.items);
}));
const partialPublishedProfiles = new Set([...fullProfiles, ...profileLevelProfiles].filter((username) => {
  const snapshot = snapshotData.get(username);
  return !snapshot || !hasCompleteReelCoverage(snapshot.discovery.reel, snapshot.items);
}));
const completeReels = publishedReelRows.filter(isCompleteReel);
const timelineDaysByReel = new Map();
for (const reel of publishedReelRows) {
  const key = reel.shortcode || reel.url;
  const date = reelTimelineDay(reel);
  const saved = timelineDaysByReel.get(key);
  if (key && date && (!saved || (saved.estimated && !date.estimated))) {
    timelineDaysByReel.set(key, { ...date, username: reel.username });
  }
}
const reelDayBuckets = new Map();
for (const { day, username } of timelineDaysByReel.values()) {
  const bucket = reelDayBuckets.get(day) || { reels: 0, profiles: new Set() };
  bucket.reels++;
  if (username) bucket.profiles.add(username);
  reelDayBuckets.set(day, bucket);
}
const datedTimelineDays = [...reelDayBuckets.keys()].sort();
const reelTimelineRows = [];
if (datedTimelineDays.length) {
  const start = new Date(`${datedTimelineDays[0]}T00:00:00Z`), end = new Date(`${datedTimelineDays.at(-1)}T00:00:00Z`);
  for (const cursor = new Date(start); cursor <= end; cursor.setUTCDate(cursor.getUTCDate() + 1)) {
    const day = cursor.toISOString().slice(0, 10);
    const bucket = reelDayBuckets.get(day);
    reelTimelineRows.push([day, bucket?.reels || 0, bucket?.profiles.size || 0]);
  }
}
const monthKey = (value) => {
  if (typeof value !== 'string') return null;
  const match = value.match(/^(\d{4})[-/](\d{1,2})/) || value.match(/^(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{4})/i);
  if (!match) return null;
  const numericYearFirst = /^\d{4}$/.test(match[1]);
  const month = numericYearFirst ? Number(match[2]) : new Date(`${match[1]} 1, 2000`).getMonth() + 1;
  const year = numericYearFirst ? Number(match[1]) : Number(match[2]);
  return `${year}-${String(month).padStart(2, '0')}`;
};
const profileMonthCounts = new Map();
for (const { profile } of profileTableData) {
  const month = monthKey(profile.date_joined);
  if (month) profileMonthCounts.set(month, (profileMonthCounts.get(month) || 0) + 1);
}
const monthKeys = [...new Set([...profileMonthCounts.keys(), ...datedTimelineDays.map((day) => day.slice(0, 7))])].sort();
const monthlyProfiles = monthKeys.map((month) => [month, profileMonthCounts.get(month) || 0]);
const timelinePoints = reelTimelineRows.map(([day, count], index) => {
  const x = 60 + (index / Math.max(reelTimelineRows.length - 1, 1)) * 840;
  return { day, count, x };
});
const reelTimelineData = JSON.stringify({ reels: reelTimelineRows, profiles: monthlyProfiles }).replaceAll('<', '\\u003c');
const reelTimelineChart = `<section class="timeline-section" id="activity"><div class="section-head"><div><span class="overline">TEMPORAL PATTERNS</span><h2>Activity over time</h2><p>Compare daily reel totals, reels per posting profile, and monthly profile creation. Relative labels are estimated from capture day and time; dates without a year use the capture year.</p></div><strong class="timeline-total">${fmt(timelineDaysByReel.size)} dated reels</strong></div>${timelinePoints.length ? `<div class="timeline-mode-controls" role="group" aria-label="Timeline measure"><button type="button" data-timeline-mode="reels" aria-pressed="true">Reels posted</button><button type="button" data-timeline-mode="profiles" aria-pressed="false">Profiles created</button><button type="button" data-timeline-mode="per-profile" aria-pressed="false">Reels / profile</button></div><div class="timeline-controls" role="group" aria-label="Timeline range">${[['30','1M'],['90','3M'],['180','6M'],['365','1Y'],['all','All']].map(([value, label], index) => `<button type="button" data-timeline-range="${value}" aria-pressed="${index === 4}">${label}</button>`).join('')}</div><div class="timeline-chart" id="reel-timeline-chart"><svg viewBox="0 0 960 300" role="img" aria-label="Temporal activity chart"><g id="timeline-grid"></g><path id="timeline-line" class="timeline-line"></path><g id="timeline-points"></g><g id="timeline-labels"></g></svg><div id="timeline-tooltip" class="timeline-tooltip" role="status" aria-live="polite">Select or hover a point to inspect its value.</div></div><script type="application/json" id="reel-timeline-data">${reelTimelineData}</script>` : '<p class="muted">No saved temporal data is available yet.</p>'}</section>`;
const reviewReels = publishedReelRows.filter((item) => !isCompleteReel(item) && !isResolvedReel(item) && !item.previously_analyzed);
const totalMetric = (rows, key) => rows.reduce((sum, row) => sum + (numberMetric(row[key]) || 0), 0);
const measuredMetric = (rows, key) => rows.filter((row) => numberMetric(row[key]) !== null);
const compactTotal = (value) => {
  if (!Number.isFinite(value)) return 'Unavailable';
  const units = [[1e12, 'tn'], [1e9, 'bn'], [1e6, 'mn'], [1e3, 'k']];
  const unit = units.find(([threshold]) => value >= threshold);
  if (!unit) return fmt(value);
  const scaled = value / unit[0];
  const decimals = scaled >= 100 ? 0 : scaled >= 10 ? 1 : 2;
  return `${Number(scaled.toFixed(decimals))}${unit[1]}`;
};
const metricTotal = (rows, kind, key) => {
  const measured = rows.filter((row) => row.kind === kind && numberMetric(row[key]) !== null);
  if (!measured.length) return { display: 'Unavailable', actual: 'Unavailable', title: 'No saved value is available.' };
  const total = totalMetric(measured, key);
  const approximate = measured.some((row) => row[key]?.approximate);
  return {
    display: compactTotal(total),
    actual: fmt(total),
    title: `Full stored total: ${fmt(total)}${approximate ? ' · Some source labels were abbreviated by Instagram.' : ''}`
  };
};
const totalCell = (summary, label) => `<span class="compact-total" title="${esc(summary.title)}" aria-label="${esc(`${label}: ${summary.actual}`)}">${esc(summary.display)}</span>`;
const countValues = (values) => Object.entries(values.reduce((counts, value) => {
  if (value) counts[value] = (counts[value] || 0) + 1;
  return counts;
}, {})).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
const countryRows = countValues(publishedSnapshotProfiles.map((username) => snapshotData.get(username).profile.account_based_in));
const countryCentroids = { India:[77,22], 'United States':[-100,38], Canada:[-106,57], Mexico:[-102,23], Brazil:[-52,-10], Argentina:[-64,-34], Colombia:[-74,4], Peru:[-76,-10], Russia:[90,60], China:[104,35], Japan:[138,36], Uzbekistan:[64,41], Pakistan:[69,30], Bangladesh:[90,24], Indonesia:[117,-2], Australia:[134,-25], 'United Kingdom':[-3,55], France:[2,46], Germany:[10,51], Spain:[-4,40], Italy:[12,42], Turkey:[35,39], Egypt:[30,27], Nigeria:[8,9], 'South Africa':[24,-30], Kenya:[37,0], Ukraine:[32,49] };
const tableTotals = summarizeProfileTable(profileTableData);
const economics = summarizeEconomicBenchmarks(profileTableData, tableTotals);
const countryMetricFields = ['comments', 'likes', 'views'];
const countryMetricMap = new Map();
for (const { profile, observations } of profileTableData) {
  const country = profile.account_based_in;
  if (!knownCountry(country)) continue;
  const row = countryMetricMap.get(country) || { name: country, profiles: 0, comments: 0, likes: 0, views: 0, coverage: { comments: 0, likes: 0, views: 0 } };
  row.profiles += 1;
  for (const field of countryMetricFields) {
    const measured = measuredMetric(observations, field);
    if (!measured.length) continue;
    row.coverage[field] += 1;
    row[field] += totalMetric(measured, field);
  }
  countryMetricMap.set(country, row);
}
const countryMetricRows = [...countryMetricMap.values()].sort((a, b) => b.profiles - a.profiles || a.name.localeCompare(b.name));
const countryProfileRanks = new Map(countryMetricRows.map((row, index) => [row.name, index + 1]));
// The profile source and world-atlas use different names for the US. Resolve
// aliases in the direction used by the map geometry (map name -> data name).
const countryAliases = { 'united states of america': 'united states' };
const countryMetricByName = new Map(countryMetricRows.map((row) => [row.name.toLowerCase(), row]));
const countryCoverage = Object.fromEntries(['profiles', ...countryMetricFields, 'earnings'].map((metric) => [
  metric, countryMetricRows.reduce((sum, row) => sum + (metric === 'profiles' ? row.profiles : metric === 'earnings' ? economics.countries.get(row.name)?.profiles || 0 : row.coverage[metric]), 0)
]));
const countryCoverageAttrs = (coverage) => Object.entries(coverage)
  .map(([metric, count]) => `data-${metric}-count="${count}"`).join(' ');
const countryEarningsAttrs = (row) => {
  const country = economics.countries.get(row.name);
  const total = country?.payout || [0, 0], average = country?.average || [0, 0];
  return `data-earnings-count="${country?.profiles || 0}" data-earnings="${(average[0] + average[1]) / 2}" data-earnings_total="${(total[0] + total[1]) / 2}" data-earnings_low="${average[0]}" data-earnings_high="${average[1]}" data-earnings_total_low="${total[0]}" data-earnings_total_high="${total[1]}"`;
};
const countryMetricAttrs = (row) => `data-profiles="${row.profiles}" ${countryCoverageAttrs(row.coverage)} ${countryEarningsAttrs(row)} ${countryMetricFields.map((field) =>
  `data-${field}="${row[field] / Math.max(row.coverage[field], 1)}" data-${field}_total="${row[field]}"`
).join(' ')}`;
const countryLabelAnchors = { 'United States of America': [-100, 38] };
const worldMapCountryPaths = worldFeatures.map((country) => {
  const name = country.properties?.name || '';
  const row = countryMetricByName.get(name.toLowerCase()) || countryMetricByName.get(countryAliases[name.toLowerCase()]);
  const attrs = row ? countryMetricAttrs(row) : '';
  const [x, y] = countryLabelAnchors[name] ? worldProjection(countryLabelAnchors[name]) : worldPath.centroid(country);
  return `<path class="world-country${row ? ' map-country' : ''}" data-country="${esc(name)}" ${attrs} d="${worldPath(country)}"></path>${row ? `<text class="map-country-label" data-label-for="${esc(name)}" data-area="${worldPath.area(country).toFixed(1)}" x="${x.toFixed(1)}" y="${y.toFixed(1)}">#${countryProfileRanks.get(row.name) || ''}</text>` : ''}`;
}).join('');
const hashtagRows = countValues(completeReels.flatMap((item) => item.hashtags || []));
const topReels = [...publishedReelRows].filter((item) => numberMetric(item.views) !== null)
  .sort((a, b) => numberMetric(b.views) - numberMetric(a.views)).slice(0, 10);
const exactPostRows = publishedSnapshotProfiles.map((username) => snapshotData.get(username).profile.posts_count).filter((value) => numberMetric(value) !== null);
const primaryAnalysisReels = publishedReelRows.filter(hasPrimaryAnalysis);
const deepAnalysisReels = publishedReelRows.filter((item) => isCompleteReel(item) || isResolvedReel(item) || item.previously_analyzed);
const overview = {
  publicRecords: publishedProfiles.length,
  completelyAnalyzedProfiles: completelyAnalyzedProfiles.size,
  profileRecords: publishedSnapshotProfiles.length,
  excludedRecords: excludedProfiles.length,
  availableProfiles: allProfiles.filter((username) => !excludedSet.has(username)).length,
  reelDiscoveryProfileCount,
  nearTerm: tableTotals.nextToAnalyze,
  reelUrls: publishedReelUrls,
  reelDetails: deepAnalysisReels.length,
  reelPending: reviewReels.filter(item => !needsAccessReview(item) && !['partial', 'failed'].includes(item.status)).length,
  reelPartial: reviewReels.filter((item) => item.status === 'partial' && !needsAccessReview(item)).length,
  reelFailed: reviewReels.filter((item) => item.status === 'failed' && !needsAccessReview(item)).length,
  reelAccessReview: reviewReels.filter(needsAccessReview).length,
  reelResolved: publishedReelRows.filter(isResolvedReel).length,
  reelExcluded: 0,
  posts: exactPostRows.reduce((sum, value) => sum + numberMetric(value), 0),
  views: totalMetric(publishedReelRows, 'views'),
  viewsCovered: measuredMetric(publishedReelRows, 'views').length,
  likes: totalMetric(publishedReelRows, 'likes'),
  likesCovered: measuredMetric(publishedReelRows, 'likes').length,
  comments: totalMetric(publishedReelRows, 'comments'),
  commentsCovered: measuredMetric(publishedReelRows, 'comments').length,
  viewsApproximate: measuredMetric(publishedReelRows, 'views').some((item) => item.views.approximate),
  likesApproximate: measuredMetric(publishedReelRows, 'likes').some((item) => item.likes.approximate),
  commentsApproximate: measuredMetric(publishedReelRows, 'comments').some((item) => item.comments.approximate)
};
const reelStatusTotal = overview.reelDetails + overview.reelPending + overview.reelPartial + overview.reelFailed + overview.reelAccessReview + overview.reelExcluded;
if (reelStatusTotal !== overview.reelUrls) throw new Error(`Reel status totals cover ${reelStatusTotal} of ${overview.reelUrls} discovered URLs.`);


function shell({ title, description, base, active, profileKey, content }) {
  const siteUrl = 'https://dedgram.vercel.app';
  const shareImage = `${siteUrl}/assets/share-card.png`;
  const path = profileKey ? `/profiles/${encodeURIComponent(profileKey)}/` : active === 'catalog' ? '/profiles/' : '/';
  const socialMetadata = [
    ['og:type', 'website'],
    ['og:site_name', 'dedgram'],
    ['og:url', siteUrl + path],
    ['og:title', title],
    ['og:description', description],
    ['og:image', shareImage],
    ['og:image:type', 'image/png'],
    ['og:image:width', '1200'],
    ['og:image:height', '630'],
    ['og:image:alt', 'Dedgram. How dead is the internet? One reel at a time.'],
  ].map(([property, value]) => `<meta property="${property}" content="${esc(value)}">`).join('');
  const twitterMetadata = [
    ['twitter:card', 'summary_large_image'],
    ['twitter:title', title],
    ['twitter:description', description],
    ['twitter:image', shareImage],
    ['twitter:image:alt', 'Dedgram. How dead is the internet? One reel at a time.'],
  ].map(([name, value]) => `<meta name="${name}" content="${esc(value)}">`).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#ffffff"><meta name="description" content="${esc(description)}">${socialMetadata}${twitterMetadata}<title>${esc(title)}</title><link rel="icon" href="${base}assets/favicon.svg" type="image/svg+xml"><link rel="stylesheet" href="${base}assets/site.css"><script src="${base}assets/site.js" defer></script></head><body><a class="skip-link" href="#main">Skip to content</a><header class="topbar"><div class="topbar-inner"><a class="brand" href="${base}" aria-label="dedgram home"><img class="brand-icon" src="${base}assets/favicon.svg" alt=""><span>dedgram</span></a><nav aria-label="Main navigation"><a class="${active === 'catalog' ? 'active' : ''}" href="${base}profiles/">Profiles</a><a class="${active === 'overview' ? 'active' : ''}" href="${base}">Overview</a>${profileKey ? `<a class="${active === 'profile' ? 'active' : ''}" href="./">Profile record</a>` : ''}</nav><span class="nav-status">COLLECTION IN PROGRESS</span></div></header><main id="main">${content}</main><footer class="footer"><div><strong>dedgram</strong><p>Saved profile records.</p></div><div><span>Updated ${esc(buildDate)}</span><span>Metrics reflect the saved snapshot.</span></div></footer></body></html>`;
}

const publishedSet = new Set(publishedProfiles);
const catalogCard = (username, i, ready) => {
  const excludedRecord = exclusionRecords.profiles?.[username];
  const label = retainedMetricSet.has(username) ? 'Unavailable; saved metrics retained for analysis' : excludedRecord ? (excludedRecord.deletion_assessment?.status === 'suspected_deleted' ? 'Unavailable; suspected deleted' : `Excluded after initial collection: ${excludedRecord.status}`) : profileLevelSet.has(username) ? 'Profile saved; deep analysis pending' : partialPublishedProfiles.has(username) ? 'Deep analysis partial' : ready ? 'Deep analysis complete' : 'Primary analysis pending';
  const tag = retainedMetricSet.has(username) ? 'Historical record' : excludedRecord ? 'Excluded from analysis' : profileLevelSet.has(username) ? 'Profile saved' : ready ? 'View record' : 'Not analyzed';
  const inner = `<span class="row-number">${String(i + 1).padStart(3, '0')}</span><span class="row-title"><strong>@${esc(username)}</strong><small>${esc(label)}</small></span><span class="row-tag ${ready ? 'live' : ''}">${esc(tag)}</span>`;
  return `<article class="profile-row" data-catalog-row><div class="profile-row-main">${ready ? `<a class="profile-internal" href="./profiles/${username}/" aria-label="View saved profile data for @${username}">${inner}</a>` : `<div class="profile-internal">${inner}</div>`}</div><div class="row-external">${external(profileInstagramUrl(username), 'Instagram', 'external-link')}</div></article>`;
};
const publishedCards = publishedProfiles.map((username) => catalogCard(username, index.profile_keys.indexOf(username), true)).join('');
const publishedCount = publishedProfiles.length;
const catalogCards = publishedCards;
const catalogHtml = shell({ title: 'Profiles Â· dedgram', description: 'Explore every profile saved in the dedgram research records.', base: './', active: 'catalog', content: `<section class="hero catalog-hero"><div class="hero-copy"><div class="eyebrow">PROFILE INDEX / COMPLETE RECORD</div><h1>Profiles,<br>on record.</h1><p>${fmt(index.profile_keys.length)} profiles saved in the repository. Each record shows its current collection state.</p><div class="hero-actions"><a class="button primary" href="#directory">Browse profiles</a></div></div><div class="hero-count" aria-label="${fmt(publishedCount)} profiles on record"><strong>${String(publishedCount).padStart(3, '0')}</strong><span>PROFILES ON RECORD</span></div></section><section class="stat-strip" aria-label="Collection status"><div><span>PROFILES</span><strong>${fmt(index.profile_keys.length)}</strong><small>profile records saved</small></div><div><span>AVAILABLE</span><strong>${fmt(overview.availableProfiles)}</strong><small>not explicitly excluded</small></div><div><span>EXCLUDED</span><strong>${fmt(overview.excludedRecords)}</strong><small>status records retained</small></div></section><section class="directory" id="directory"><div class="section-head"><div><span class="overline">01 / ALL PROFILE RECORDS</span><h2>Collection status</h2><p>Complete, partial, pending, and excluded records remain visible together.</p></div><div class="directory-search"><label for="catalog-search">Find a profile</label><input id="catalog-search" type="search" placeholder="Search @username" autocomplete="off"></div></div><div class="directory-toolbar"><span id="catalog-count">${fmt(index.profile_keys.length)} profiles shown</span><span>REPOSITORY RECORDS</span></div><div class="profile-list" id="profile-list">${catalogCards}</div><p class="empty-state" id="catalog-empty" hidden>No profiles match that search.</p></section>` });

const zeroReelLabelledCatalogHtml = [...zeroReelProfiles].reduce((html, username) => {
  const escapedUsername = username.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return html.replace(new RegExp(`(<strong>@${escapedUsername}<\\/strong><small>)[^<]*(</small>)`, 'g'), '$1Profile saved; no reels found$2');
}, catalogHtml);
const catalogHtmlForOutput = publishedProfiles.reduce((html, username) => {
  const excludedRecord = exclusionRecords.profiles?.[username];
  const label = retainedMetricSet.has(username) ? 'Unavailable; saved metrics retained for analysis' : excludedRecord ? (excludedRecord.deletion_assessment?.status === 'suspected_deleted' ? 'Unavailable; suspected deleted' : `Excluded after initial collection: ${excludedRecord.status}`) : profileLevelSet.has(username) ? 'Profile saved; deep analysis pending' : partialPublishedProfiles.has(username) ? 'Deep analysis partial' : 'Deep analysis complete';
  const escapedUsername = username.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return html.replace(new RegExp(`(<strong>@${escapedUsername}<\\/strong><small>)[^<]*(</small>)`, 'g'), `$1${esc(label)}$2`);
}, zeroReelLabelledCatalogHtml);
const publicCatalogHtml = catalogHtmlForOutput
  .replace(`${fmt(index.profile_keys.length)} profiles shown`, `${fmt(publishedCount)} profiles shown`)
  .replace('<strong>@illmisguideyou</strong><small>Profile and reel analysis complete</small>', '<strong>@illmisguideyou</strong><small>Profile saved; deep analysis pending</small>')
  .replaceAll('Profile and reel analysis complete', 'Deep analysis complete')
  .replaceAll('Partial reel coverage', 'Deep analysis partial')
  .replaceAll('Resolved:', 'Excluded after initial collection:')
  .replace('<a class="brand" href="./"', '<a class="brand" href="../"')
  .replace('<a class="active" href="./profiles/">Profiles', '<a class="active" href="../profiles/">Profiles')
  .replace('<a class="" href="./">Overview', '<a class="" href="../">Overview')
  .replaceAll('href="./assets/', 'href="../assets/')
  .replaceAll('src="./assets/', 'src="../assets/')
  .replaceAll('href="./profiles/', 'href="./');

const overviewBars = rows => rows.length ? rows.map(([name, count]) => `<div class="bar-row"><div><span>${esc(name)}</span><strong>${fmt(count)}</strong></div><div class="bar-track"><span style="width:${Math.max(5, Math.round(count / Math.max(rows[0][1], 1) * 100))}%"></span></div></div>`).join('') : '<p class="muted">No completed data yet.</p>';
const wordStopWords = new Set('a an and are as at be been being but by can could did do does doing for from had has have he her here hers him his how i if in into is it its just me more most my no not of on or our ours she so some than that the their theirs them then there these they this those through to too us very was we were what when where which who will with you your yours all about account bio com contact dm follow followers http https instagram link official page www'.split(' '));
const wordPattern = /https?:\/\/\S+|www\.\S+|[@#][\p{L}\p{N}_.-]+|[\p{L}\p{M}\p{N}]+(?:['’.-][\p{L}\p{M}\p{N}]+)*/gu;
const wordsFor = (value, omitCommon) => (String(value || '').match(wordPattern) || [])
  .map(word => word.toLocaleLowerCase())
  .filter(word => !omitCommon || (!/^(?:https?:\/\/|www\.|[@#])/.test(word) && word.length >= 3 && !wordStopWords.has(word) && !/^\d+$/.test(word)));

const profileBios = profileTableData.map(({ profile }) => profile.bio).filter(value => typeof value === 'string' && value.trim());
const reelCaptions = [...new Map(publishedReelRows
  .filter(({ caption, shortcode, url }) => (shortcode || url) && typeof caption === 'string' && caption.trim())
  .map(({ shortcode, url, caption }) => [shortcode || url, caption])).values()];
const bioWordColumn = (rows, start, maximum) => rows.length ? rows.map(([word, count], index) => `<div class="bio-word-row"><span class="bio-word-rank">${String(index + 1 + start).padStart(2, '0')}</span><strong>${esc(word)}</strong><span class="bio-word-count">${fmt(count)}</span><div class="bar-track"><span style="width:${Math.max(5, Math.round(count / Math.max(maximum, 1) * 100))}%"></span></div></div>`).join('') : '<p class="muted">No matching saved words.</p>';
const bioWordGrid = rows => `<div class="bio-word-grid"><div class="bio-word-column">${bioWordColumn(rows.slice(0, 10), 0, rows[0]?.[1])}</div><div class="bio-word-column">${bioWordColumn(rows.slice(10, 20), 10, rows[0]?.[1])}</div></div>`;
const wordSection = ({ label, heading, texts, coverage }) => {
  const ranked = omitCommon => countValues(texts.flatMap(value => wordsFor(value, omitCommon))).slice(0, 20);
  return `<section class="bio-word-section" data-word-section><div class="section-head"><div><span class="overline">${label} / TOP 20</span><h2>${heading}</h2><p>Word occurrences across ${fmt(texts.length)} ${coverage}.</p><button class="bio-word-toggle" type="button" data-word-toggle aria-pressed="false">Omit common filler, links, mentions &amp; hashtags</button></div></div><div data-word-view="all">${bioWordGrid(ranked(false))}</div><div data-word-view="filtered" hidden>${bioWordGrid(ranked(true))}</div></section>`;
};
const bioWordSection = wordSection({ label: 'BIO LANGUAGE', heading: 'Most common words in profile bios', texts: profileBios, coverage: 'profiles with saved bios' });
const captionWordSection = wordSection({ label: 'REEL LANGUAGE', heading: 'Most common words in reel captions', texts: reelCaptions, coverage: 'reels with saved captions' });
const textMatchSection = ({ heading, texts, recordLabel }) => {
  const rows = buildContext.text[recordLabel === 'profiles' ? 'bios' : 'captions'].rows.map(({ text, exact, similar }) =>
    `<tr><td class="text-match-copy">${esc(text)}</td><td>${fmt(exact)}</td><td>${fmt(similar)}</td><td><strong>${fmt(exact + similar)}</strong></td></tr>`).join('');
  return `<section class="overview-panel text-match-panel"><h2>${heading}</h2><p class="panel-foot">Up to 10 groups ranked by matching ${recordLabel}. Exact counts include the displayed text. Similar matches share at least 80% character-pair similarity with the displayed text. Each ${recordLabel === 'profiles' ? 'profile' : 'reel'} counts in one group.</p>${rows ? `<div class="table-wrap"><table aria-label="${heading}"><thead><tr><th scope="col">Saved text</th><th scope="col">Exact</th><th scope="col">80%+ similar</th><th scope="col">Total</th></tr></thead><tbody>${rows}</tbody></table></div>` : '<p class="muted">No matching saved text.</p>'}</section>`;
};
const bioMatchSection = textMatchSection({ heading: 'Exact bio matches', texts: profileBios, recordLabel: 'profiles' });
const captionMatchSection = textMatchSection({ heading: 'Exact caption matches', texts: reelCaptions, recordLabel: 'reels' });
const savedProfileNames = new Set(publishedSnapshotProfiles);
const profilePhotoFiles = [...new Set([...(await readdir(join(source, 'media'))), ...Object.keys(mediaAliases)])]
  .filter(file => /^avatar-[a-z0-9._]+\.jpg$/i.test(file))
  .sort((a, b) => a.localeCompare(b));
const profilePhotoTiles = profilePhotoFiles.map(file => {
  const username = file.slice('avatar-'.length, -'.jpg'.length);
  const photo = `<img src="../media/${esc(mediaAliases[file] || file)}" alt="@${esc(username)}" title="@${esc(username)}" loading="lazy" decoding="async">`;
  return `<li>${savedProfileNames.has(username) ? `<a href="../profiles/${encodeURIComponent(username)}/">${photo}</a>` : photo}</li>`;
}).join('');
const profilePhotoSection = `<section class="overview-panel"><h2>Profile photos</h2><p class="panel-foot">${fmt(profilePhotoFiles.length)} saved profile photos.</p>${profilePhotoTiles ? `<ul class="profile-photo-grid">${profilePhotoTiles}</ul>` : '<p class="muted">No saved profile photos.</p>'}</section>`;
const coverPublication = await readJson('manual-cover-publication.json');
const superalbumTotals = summarizeSuperalbums(coverPublication.superalbums || [], publishedReelRows, await readJson('reel-covers.json'));
const superalbumColumns = [
  ['profiles', 'Profiles'], ['views', 'Views'], ['likes', 'Likes'], ['comments', 'Comments'],
  ['average_views', 'Avg views'], ['average_likes', 'Avg likes'], ['average_comments', 'Avg comments'], ['reels', 'Reels']
];
const compactNumber = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
const superalbumRows = superalbumTotals.map(row => `<tr><th scope="row">${esc(row.name)}</th>${superalbumColumns.map(([field]) => `<td data-value="${Number.isFinite(row[field]) ? row[field] : ''}" title="${fmt(row[field])}">${Number.isFinite(row[field]) ? compactNumber.format(row[field]) : 'Unavailable'}</td>`).join('')}</tr>`).join('');
const superalbumSection = `<section class="overview-panel"><h2>Superalbum totals</h2><p class="panel-foot">Reels from albums assigned to each superalbum, including drafts and the active album. Profiles are counted once per superalbum. Averages divide saved reel totals by distinct profiles. Missing metrics are omitted from sums; totals may be partial. Albums without a superalbum are excluded. Click a column heading to sort; click again to reverse. Hover over a number for its full value.</p><div class="table-wrap"><table data-superalbum-table aria-label="Reel metrics by superalbum"><thead><tr><th scope="col">Superalbum</th>${superalbumColumns.map(([, label], index) => `<th scope="col" aria-sort="none"><button type="button" class="superalbum-sort" data-sort-column="${index + 1}">${label}<span aria-hidden="true"> ↕</span></button></th>`).join('')}</tr></thead><tbody>${superalbumRows || '<tr><td colspan="9">No superalbums yet.</td></tr>'}</tbody></table></div></section>`;
const coverGroups = { ...coverCollections,
  groups: [...coverCollections.groups].sort((a, b) => b.reels - a.reels || a.file.localeCompare(b.file)) };
const reusedCoverTiles = (await Promise.all(coverGroups.groups.map(async ({ file, name, reels, profiles, usernames }, tileIndex) => {
  if (!Array.isArray(usernames)) throw new Error('Cover profile links require refreshed analysis. Run npm run publish-covers, then npm run build.');
  const owners = await Promise.all(usernames.filter(username => savedProfileNames.has(username)).map(async username => {
    const avatar = await localImage(`avatar-${username}.jpg`);
    return `<a class="cover-owner" href="../profiles/${encodeURIComponent(username)}/">${avatar ? `<img src="../media/${esc(avatar)}" alt="" loading="lazy" decoding="async">` : '<span class="cover-owner-fallback" aria-hidden="true">@</span>'}<span>@${esc(username)}</span></a>`;
  }));
  return `<li class="reused-cover-tile" title="${esc(name || 'Untitled collection')}"><button class="cover-owner-trigger" type="button" aria-expanded="false" aria-controls="cover-owners-${tileIndex}" aria-label="Show ${fmt(profiles)} profiles using this cover"><img src="../media/${esc(mediaAliases[file] || file)}" alt="" loading="lazy" decoding="async"><span class="reused-cover-count">${fmt(reels)} (${fmt(profiles)})</span></button><div class="cover-owners" id="cover-owners-${tileIndex}" hidden><div class="cover-owner-list">${owners.join('')}</div></div></li>`;
}))).join('');
const reusedCoverSection = `<section class="overview-panel"><h2>Reel cover collections</h2><p class="panel-foot">${fmt(coverGroups.groups.length)} completed manual collections covering ${fmt(coverGroups.scanned)} reels. Each collection shares one reference image. Miscellaneous and unreviewed covers are not published. Counts show reels and distinct profiles.</p>${reusedCoverTiles ? `<ul class="reused-cover-grid">${reusedCoverTiles}</ul>` : '<p class="muted">No reused covers found in the saved images.</p>'}</section>`;
const countryChanges = profileTableData.flatMap(({ username, profile }) =>
  (profile.country_changes || []).map(change => ({ username, ...change })))
  .sort((a, b) => (b.observed_at || '').localeCompare(a.observed_at || '') || a.username.localeCompare(b.username));
const countryChangeRows = countryChanges.map(({ username, from, to }) => `<tr><td><a href="../profiles/${esc(username)}/">@${esc(username)}</a></td><td>${esc(from)}</td><td>${esc(to)}</td></tr>`).join('');
const countryChangePanel = `<section class="overview-panel country-change-panel"><h2 id="country-change-title">Profile country changes</h2>${countryChangeRows ? `<table class="country-change-table" aria-labelledby="country-change-title"><thead><tr><th scope="col">Profile</th><th scope="col">Before</th><th scope="col">After</th></tr></thead><tbody>${countryChangeRows}</tbody></table>` : '<p class="muted">No saved country changes.</p>'}</section>`;
const hashtagLimit = 15;
const hashtagPanel = `<section class="overview-panel hashtag-panel"><span class="overline">REEL LANGUAGE / TOP ${hashtagLimit}</span><h2>Frequent hashtags</h2>${overviewBars(hashtagRows.slice(0, hashtagLimit))}<p class="panel-foot">From completed reel captions.</p></section>`;
const metricLabels = { profiles: 'Profiles', comments: 'Average comments / profile', likes: 'Average likes / profile', views: 'Average views / profile', comments_total: 'Total comments', likes_total: 'Total likes', views_total: 'Total views / plays', earnings_total: 'Historical payout equivalent — total (USD)', earnings: 'Historical payout equivalent / profile (USD)' };
const countryMapMarks = countryMetricRows.map((row) => {
  const point = countryCentroids[row.name]; if (!point) return '';
  const x = 480 + point[0] * 2.05, y = 188 - point[1] * 1.65;
  return `<g class="country-mark" data-country="${esc(row.name)}" tabindex="0" role="img" aria-label="${esc(row.name)}"><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" ${countryMetricAttrs(row)}></circle><text x="${x.toFixed(1)}" y="${(y - 11).toFixed(1)}">${esc(row.name)}</text></g>`;
}).join('');
const countryRankingRows = countryMetricRows.map((row, index) => `<div class="country-rank"${index >= 7 ? ' hidden' : ''} ${countryMetricAttrs(row)}><div><span>${esc(row.name)}</span><strong class="country-rank-value"><span class="country-rank-number">${fmt(row.profiles)}</span> <small hidden>(${fmt(row.profiles)} ${row.profiles === 1 ? 'profile' : 'profiles'})</small></strong></div><div class="bar-track"><span></span></div></div>`).join('');
const countryExplorer = `<section class="country-explorer" id="geography"><div class="country-map-panel"><div class="section-head"><div><span class="overline">PROFILE ORIGINS</span><h2>Where the profiles come from</h2></div></div><div class="world-map"><div class="map-sidebar"><label class="metric-select map-metric" for="country-metric">SHADE BY<select id="country-metric">${Object.entries(metricLabels).map(([value, label]) => `<option value="${value}">${label}</option>`).join('')}</select></label><aside class="country-ranking map-ranking"><span class="overline">PROFILE COMPARISON / TOP 7</span><h2 id="country-ranking-title"><span>Profiles</span> <small id="country-ranking-coverage" ${countryCoverageAttrs(countryCoverage)}>${fmt(countryCoverage.profiles)} profiles</small></h2>${countryRankingRows}<p class="rank-count-note" hidden>Numbers in parentheses are profile counts for the selected metric.</p></aside></div><div class="map-viewport"><svg id="country-map" viewBox="115 12 730 356" role="img" aria-label="World map showing profile origins"><g id="country-map-layer">${worldMapCountryPaths}${countryMapMarks}</g></svg><div class="map-toolbar" aria-label="Map controls"><button type="button" data-map-zoom="out" aria-label="Zoom out">−</button><button type="button" data-map-zoom="reset" aria-label="Reset map zoom">Reset</button><button type="button" data-map-zoom="in" aria-label="Zoom in">+</button></div></div></div><p class="panel-foot">Country fill intensity uses the selected metric. Hover or tap a country for its value. Coverage includes profiles with a stated country and a saved value for the selected metric.</p><p class="panel-foot" id="country-payout-note" hidden>Historical payout equivalents use $0.017?$0.16 per 1,000 saved reel views. Shading and ranking use the range midpoint; displayed values retain both bounds. Per-profile values divide by profiles with saved views, including zeroes. Countries describe accounts, not audiences or monetization eligibility. Hypothetical only; actual payouts may be zero.</p></div></section>`;
const overviewAccountRows = profileTableData.map(({ username, profile, discovery, items, observations }) => {
  const reels = observations;
  const handled = observations.filter(item => isCompleteReel(item) || isResolvedReel(item) || item.previously_analyzed).length;
  const status = retainedMetricSet.has(username) ? 'Unavailable; historical metrics retained' : profileLevelSet.has(username) ? (discovery.reel.complete ? 'Profile and reel grid complete' : 'Profile details complete; reel grid pending') : partialPublishedProfiles.has(username) ? 'Partial reel coverage' : 'Deep analysis complete';
  const totalFor = field => discovery.reel.complete && reels.length === 0
    ? { display: '0', actual: '0', title: 'Confirmed empty reel grid; total is zero.' }
    : metricTotal(observations, 'reel', field);
  const reelLikes = totalFor('likes');
  const reelComments = totalFor('comments');
  const reelViews = totalFor('views');
  return `<tr><td><a href="../profiles/${username}/">@${esc(username)}</a><small class="cell-note">${esc(status)}</small></td><td>${esc(profile.account_based_in || 'Unavailable')}</td><td>${esc(profile.date_joined || 'Unavailable')}</td><td>${esc(metric(profile.posts_count))}</td><td>${discovery.reel.complete ? fmt(reels.length) : discovery.reel.attempted_at ? `${fmt(reels.length)}+ (partial)` : 'Not scanned'}</td><td>${fmt(reels.filter(hasPrimaryAnalysis).length)}</td><td>${fmt(handled)}</td><td>${totalCell(reelLikes, 'Total reel likes')}</td><td>${totalCell(reelComments, 'Total reel comments')}</td><td>${totalCell(reelViews, 'Total reel views')}</td><td>${esc(metric(profile.followers_count))}</td></tr>`;
}).join('');
const deletedProfiles = excludedProfiles.filter((username) => exclusionRecords.profiles?.[username]?.status === 'Deleted or username changed');
const ageRestrictedProfiles = excludedProfiles.filter((username) => exclusionRecords.profiles?.[username]?.status === 'Age restricted');
const falseIdentificationProfiles = excludedProfiles.filter((username) => exclusionRecords.profiles?.[username]?.status === 'False identification');
const overviewDeletedRow = (username) => {
  const excludedRecord = exclusionRecords.profiles?.[username] || {};
  const firstUnavailable = excludedRecord.deletion_date_range?.before_first_unavailable_at || excludedRecord.observed_at;
  return `<tr><td><a href="../profiles/${username}/">@${esc(username)}</a></td><td>${esc(date(excludedRecord.last_fetched_at || excludedRecord.observed_at))}</td><td>${esc(date(firstUnavailable))}</td></tr>`;
};
const overviewDeletedRows = deletedProfiles.map(overviewDeletedRow).join('');
const overviewAgeRestrictedRows = ageRestrictedProfiles.map((username) => {
  const excludedRecord = exclusionRecords.profiles?.[username] || {};
  const firstRestricted = excludedRecord.age_restriction?.before_initial_blocked_or_failed_at || excludedRecord.observed_at;
  return `<tr><td><a href="../profiles/${username}/">@${esc(username)}</a></td><td>${excludedRecord.minimum_age ? `${fmt(excludedRecord.minimum_age)}+` : 'Age restricted'}</td><td>${esc(date(excludedRecord.last_fetched_at || excludedRecord.observed_at))}</td><td>${esc(date(firstRestricted))}</td></tr>`;
}).join('');
const overviewFalseIdentificationRows = falseIdentificationProfiles.map((username) => {
  const excludedRecord = exclusionRecords.profiles?.[username] || {};
  return `<tr><td><a href="../profiles/${username}/">@${esc(username)}</a></td><td>${esc(date(excludedRecord.last_fetched_at || excludedRecord.observed_at))}</td><td>${esc(date(excludedRecord.false_identification?.identified_at || excludedRecord.observed_at))}</td><td>${esc(excludedRecord.false_identification?.reason || 'Manual review')}</td></tr>`;
}).join('');
const overviewReelRows = (await Promise.all(topReels.map(async (item) => {
  const thumb = await localImage(`${item.shortcode}.jpg`);
  const image = thumb ? `<img class="overview-reel-thumb" src="../media/${esc(thumb)}" alt="Cover image for reel ${esc(item.shortcode)}" loading="lazy">` : '<span class="overview-thumb-fallback" aria-hidden="true">REEL</span>';
  const profileStatus = item.detail_check?.profile_observation?.status;
  const unavailableLabel = profileStatus === 'unavailable_at_original_username'
    ? 'Profile appears deleted or taken down'
    : profileStatus === 'available' ? 'Reel unavailable; profile still available' : 'Reel unavailable on Instagram';
  const detailNote = item.detail_check?.status === 'unavailable' ? `<small class="cell-note">${unavailableLabel}</small>` : '';
  return `<tr><td><div class="content-cell">${image}<div><a href="${esc(item.url)}" target="_blank" rel="noopener noreferrer">${esc(item.shortcode)} ↗</a>${detailNote}</div></div></td><td><a href="../profiles/${item.username}/">@${esc(item.username)}</a></td><td>${esc(date(item.date, item.date_precision))}</td><td><strong>${esc(metric(item.views))}</strong></td><td>${esc(metric(item.likes))}</td><td>${esc(metric(item.comments))}</td></tr>`;
}))).join('');
const hasReelDetailAttempt = (items) => items.some((item) => item.kind === 'reel'
  && (item.fetched_at || item.last_attempt_at || ['complete', 'partial', 'failed', 'needs_review', 'age_restricted', 'archived', 'metrics_unavailable'].includes(item.status)));
const reelAnalysisPendingCount = publishedSnapshotProfiles.filter((username) => {
  const { discovery, items } = snapshotData.get(username);
  return !retainedMetricSet.has(username) && (discovery.reel.items || []).length > 0 && !hasReelDetailAttempt(items);
}).length;
const reelRecordProfileCount = publishedSnapshotProfiles.filter((username) => !retainedMetricSet.has(username) && hasReelDetailAttempt(snapshotData.get(username).items)).length;
const profileDetailsOnlyCount = publishedSnapshotProfiles.filter((username) => {
  const { discovery, items } = snapshotData.get(username);
  return !zeroReelProfiles.has(username) && !(discovery.reel.items || []).length
    && !items.some((item) => item.kind === 'reel');
}).length;
const profileStatusCounts = { discovery: 0, pending: 0, analyzed: 0, zero: 0, historical: 0, excluded: 0, uncollected: 0 };
for (const username of allProfiles) {
  if (excludedSet.has(username)) profileStatusCounts.excluded++;
  else if (retainedMetricSet.has(username)) profileStatusCounts.historical++;
  else if (zeroReelProfiles.has(username)) profileStatusCounts.zero++;
  else if (profileDetailsOnlyCount && !(snapshotData.get(username).discovery.reel.items || []).length) profileStatusCounts.discovery++;
  else if (reelAnalysisPendingCount && !hasReelDetailAttempt(snapshotData.get(username).items)) profileStatusCounts.pending++;
  else if (hasReelDetailAttempt(snapshotData.get(username).items)) profileStatusCounts.analyzed++;
  else profileStatusCounts.uncollected++;
}
const profileStatusRows = [
  { label: 'Reel discovery pending', count: profileStatusCounts.discovery, note: 'Profile details saved; reel count not verified', className: 'discovery' },
  { label: 'Deep analysis pending', count: profileStatusCounts.pending, note: 'URLs saved; reel pages not analyzed', className: 'pending' },
  { label: 'Reel detail records saved', count: profileStatusCounts.analyzed, note: 'Reel-level records exist', className: 'analyzed' },
  { label: 'Confirmed zero reels', count: profileStatusCounts.zero, note: 'Profile details saved; no reels posted', className: 'zero' },
  { label: 'Unavailable; saved metrics retained', count: profileStatusCounts.historical, note: 'Collection stopped; captured numbers remain in analysis', className: 'historical' },
  { label: 'Excluded after initial collection', count: profileStatusCounts.excluded, note: 'Status records kept and shown in the catalog', className: 'excluded' },
  { label: 'Profile record only', count: profileStatusCounts.uncollected, note: 'Profile data saved; no reel collection state yet', className: 'uncollected' }
];
const profileStatusTotal = profileStatusRows.reduce((sum, row) => sum + row.count, 0);
if (profileStatusTotal !== index.profile_keys.length) throw new Error(`Profile status breakdown covers ${profileStatusTotal} of ${index.profile_keys.length} catalog records.`);
const profileStatusBar = profileStatusRows.map((row) => `<span class="profile-status-segment ${row.className}" style="width:${row.count / Math.max(profileStatusTotal, 1) * 100}%" title="${esc(`${row.label}: ${row.count}`)}"></span>`).join('');
const profileStatusLegend = profileStatusRows.map((row) => `<div class="profile-status-key"><div><span class="profile-status-swatch ${row.className}" aria-hidden="true"></span><strong>${fmt(row.count)}</strong><span>${esc(row.label)}</span></div><small>${esc(row.note)}</small></div>`).join('');
const profileStatusBreakdownHtml = `<section class="profile-status-breakdown" aria-labelledby="profile-status-heading"><div class="section-head"><div><span class="overline">PROFILE STATUS / ${fmt(profileStatusTotal)} RECORDS</span><h2 id="profile-status-heading">Where every profile stands.</h2><p>The complete catalog, separated by the deepest collection state currently saved.</p></div></div><div class="profile-status-bar" role="img" aria-label="${esc(profileStatusRows.map((row) => `${row.label}: ${row.count}`).join('; '))}">${profileStatusBar}</div><div class="profile-status-legend">${profileStatusLegend}</div></section>`;
const profileTotalMetric = (summary, label) => totalCell({
  display: summary.covered ? compactTotal(summary.value) : 'Unavailable',
  actual: summary.covered ? fmt(summary.value) : 'Unavailable',
  title: summary.covered ? `Full stored total: ${fmt(summary.value)}${summary.approximate ? ' · Some source labels were abbreviated by Instagram.' : ''}` : 'No saved value is available.'
}, label);
const availableAnalyzedProfiles = [...fullProfiles, ...profileLevelProfiles]
  .filter((username) => completelyAnalyzedProfiles.has(username) || snapshotData.get(username)?.discovery.reel.previously_completed_analysis).length;
const analysisCoverageNote = (reels) => {
  const profileCount = new Set(reels.map((item) => item.username)).size;
  return `Reels from ${fmt(profileCount)} ${profileCount === 1 ? 'profile' : 'profiles'}`;
};
const collectedMetricCard = (label, value, note, extraClass = '') => `<div class="summary-card${extraClass ? ` ${extraClass}` : ''}"><div class="summary-face"><span>${label}</span><strong>${value}</strong></div><small class="summary-description">${note}</small></div>`;
const moneyValue = (amount, currency, compact = false) => new Intl.NumberFormat('en-US', {
  style: 'currency', currency, ...(compact ? { notation: 'compact', maximumFractionDigits: 1 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}).format(amount);
const moneyMetric = (amount, currency = 'USD') => {
  if (amount === null) return '<span class="economic-value">Unavailable</span>';
  const values = Array.isArray(amount) ? amount : [amount];
  const full = values.map(value => moneyValue(value, currency)).join(' – ');
  const reference = values.length > 1 ? Math.sqrt(values[0]) * Math.sqrt(values[1]) : values[0];
  const referenceFull = `${moneyValue(reference, currency)} ${currency}`;
  const rangeAttrs = values.length > 1 ? ` data-benchmark-range="${esc(`${full} ${currency}`)}" data-benchmark-reference="${esc(referenceFull)}"` : '';
  return `<span class="economic-value compact-total"${rangeAttrs} title="Hypothetical ${values.length > 1 ? 'reference' : 'benchmark'}: ${esc(referenceFull)}${values.length > 1 ? `; range: ${esc(full)} ${currency}` : ''}" aria-label="Hypothetical ${values.length > 1 ? 'reference' : 'benchmark'}: ${esc(referenceFull)}${values.length > 1 ? `; range: ${esc(full)} ${currency}` : ''}">${esc(moneyValue(reference, currency, true))}${values.length > 1 ? '<span class="economic-reference-label">benchmark reference</span>' : ''}</span>`;
};
const payoutCoverage = `${fmt(economics.reelCoverage)} reels with saved views across ${fmt(economics.profileCoverage)} profiles`;
const economicMetricCard = (label, value, note) => collectedMetricCard(label, value, note, 'economic-card');
const economicStatsHtml = `${[
  economicMetricCard('ADVERTISING-EQUIVALENT VALUE (EMV)', moneyMetric(economics.emv), `Saved reel views ÷ 1,000 × $${economicRates.cpm[0].toFixed(2)}–$${economicRates.cpm[1].toFixed(2)} CPM. Organic views are treated as equivalent paid ad impressions. ${payoutCoverage}.`),
  economicMetricCard('HISTORICAL CREATOR PAYOUT EQUIVALENT', moneyMetric(economics.payout), `Each reel’s saved views ÷ 1,000 × $${economicRates.rpm[0]}–$${economicRates.rpm[1]} RPM, summed per profile. ${payoutCoverage}. Historical invitation-only bonuses; actual payouts may be zero.`),
  economicMetricCard('PAYOUT EQUIVALENT / PROFILE', moneyMetric(economics.averagePayout), `Total historical payout equivalent ÷ ${fmt(economics.profileCoverage)} profiles with saved reel views. Includes recorded zero views; profiles without view data are omitted. Actual payouts may be zero.`),
  economicMetricCard('PAYOUT EQUIVALENT / TOP-10 PROFILE', moneyMetric(economics.topAveragePayout), `Average of the ${fmt(economics.topProfiles.length)} highest profile payout equivalents${economics.topProfiles.length < 10 ? ' (fewer than 10 profiles have saved views)' : ''}. Ranked by accumulated reel views. Actual payouts may be zero.`),
  economicMetricCard('META ADVERTISING REVENUE SCENARIO', moneyMetric(economics.metaRevenue), `Saved reel views ÷ 1,000 × $${economicRates.cpm[0].toFixed(2)}–$${economicRates.cpm[1].toFixed(2)} CPM × ${economicRates.adFrequency}. Assumes one ad per 10 organic views; this frequency is unverified. Actual attributable Meta revenue is unknown.`),
  economicMetricCard('ACCOUNT RESALE VALUE BENCHMARK', moneyMetric(economics.resale), `${fmt(tableTotals.profiles)} tracked profiles × $${economicRates.accountPrice} median advertised Instagram account price (IMC 2025). Asking prices, not completed transactions. Includes unavailable profiles, which may no longer hold resale value.`),
  economicMetricCard('FOLLOWER ACQUISITION COST EQUIVALENT', moneyMetric(economics.followerCost, 'EUR'), `${fmt(tableTotals.followers.value)} saved followers across ${fmt(tableTotals.followers.covered)} profiles ÷ 1,000 × €${economicRates.followersPerThousand.toFixed(2)}. Historical artificial-engagement market prices; does not imply these followers were purchased.`),
  economicMetricCard('LIKE ACQUISITION COST EQUIVALENT', moneyMetric(economics.likeCost, 'EUR'), `${fmt(tableTotals.likes.value)} saved reel likes across ${fmt(tableTotals.likes.covered)} reels ÷ 1,000 × €${economicRates.likesPerThousand.toFixed(2)}. Historical artificial-engagement market prices; does not imply these likes were purchased.`)
].join('')}<div class="economic-methodology"><details><summary>Hypothetical benchmarks · About these estimates</summary><p>Historical comparisons in USD, except acquisition costs in EUR. These measure different economic concepts and must not be added together. They are not verified revenue.</p><p>For a range, the large number is a benchmark reference: the geometric midpoint, √(lower bound × upper bound). Hover, focus or tap a cell for both bounds. This balances proportional distance between the rates; it is not a statistical expected value or a prediction. Saved views determine the scale, but do not establish which rate applies: audience geography, monetization eligibility and qualified views are unknown.</p><p>Hypothetical benchmarks, not verified earnings. Actual creator payouts may be zero. Missing data is omitted; saved counts can be partial or approximate. These values cover stored observations, not revenue earned during the analysis period. Do not add these benchmarks together.</p><h3>Rates, sources and calculation notes</h3><ul>
<li><strong>Advertising equivalent:</strong> views ÷ 1,000 × $2.10–$4.29. The brief’s comparison range draws on different historical samples: <a href="https://static1.squarespace.com/static/6750cbc654f019724aa77bef/t/699778673dabb31d6f07b00f/1771534440001/Emplifi-Social-Media-Benchmarks-Report.pdf#page=18">Emplifi’s 2026 placement benchmarks (p. 18)</a> and <a href="https://www.guptamedia.com/insights/instagram-ads-cost">Gupta Media’s January 2025 Reels CPM</a>. It is not a current universal CPM or an observed Dedgram ad rate. Organic views are assumed equivalent to paid impressions.</li>
<li><strong>Historical creator payout:</strong> views ÷ 1,000 × $0.017–$0.16, based on <a href="https://medium.com/@jncelee/how-much-instagram-paid-me-for-4-million-views-with-screenshots-43282d7ad591">one creator’s 2024 report</a> and <a href="https://www.tubefilter.com/2024/04/05/instagram-spring-bonus-creator-monetization/">Tubefilter’s 2024 bonus reporting</a>. These are historical examples, not a guaranteed payout range. Invitations, eligibility, qualified views, bonus windows and caps are unknown here. Actual payouts may be zero. Reel equivalents are added without intermediate rounding. Averages divide by profiles with saved views, including zeroes; the top 10 are ranked by their profile sums and use the actual number available if fewer than 10.</li>
<li><strong>Meta advertising scenario:</strong> views ÷ 1,000 × CPM × 0.10. One ad per 10 organic views is an unverified modelling assumption. <a href="https://www.sec.gov/Archives/edgar/data/1326801/000162828026003942/meta-20251231.htm">Meta’s 2025 annual report</a> provides company-level context, not this ad frequency or attributable revenue for these profiles.</li>
<li><strong>Resale benchmark:</strong> tracked profiles × $298, the median advertised Instagram account price in <a href="https://scnps.co/papers/social_media_trade_imc25.pdf">IMC 2025’s account-trading study</a>. This is not an appraisal or evidence of a sale; unavailable accounts may have no resale value.</li>
<li><strong>Engagement acquisition:</strong> followers ÷ 1,000 × €4.30 and likes ÷ 1,000 × €1.30, shown separately using <a href="https://www.uc3m.es/ss/Satellite/UC3MInstitucional/en/Detalle/Comunicacion_C/1371353770494/1371303851915/A_study_analyses_fake_interaction_services_on_social_media">UC3M/IMDEA’s 2023 study summary</a>. These are historical cost comparisons, not evidence of purchased engagement. EUR is kept separate from USD; no exchange rate is assumed.</li>
<li><strong>Country views:</strong> group profile payout equivalents by saved account country. Use the same global RPM range everywhere; account country does not identify audience geography or monetization eligibility. Profiles without a stated country stay in global totals and are omitted from the map.</li>
</ul></details></div>`;
const collectedMetricsHtml = `<section class="stat-strip overview-stat-strip secondary-stats combined-stats" aria-label="Public collection statistics"><div class="combined-stats-heading"><span class="overline">ACTUAL STORED NUMBERS</span><h2>Saved profile and reel totals</h2><p>Collection status and stored totals from the current public snapshot.</p></div>${[
  collectedMetricCard('PROFILES WITH DEEP ANALYSIS', `${fmt(availableAnalyzedProfiles)}/${fmt(overview.availableProfiles)}`, 'Available profiles with completed deep analysis on record'),
  collectedMetricCard('REELS DISCOVERED', fmt(overview.reelUrls), `${fmt(overview.reelDiscoveryProfileCount)} profiles with saved reel URL inventories`),
  collectedMetricCard('PRIMARY ANALYSIS (reels)', fmt(primaryAnalysisReels.length), analysisCoverageNote(primaryAnalysisReels)),
  collectedMetricCard('DEEP ANALYSIS (reels)', fmt(overview.reelDetails), analysisCoverageNote(deepAnalysisReels)),
  collectedMetricCard('COUNTRIES REPRESENTED', fmt(tableTotals.countries), `${fmt(tableTotals.countryCoverage)} profiles with a country on record`),
  collectedMetricCard('INSTAGRAM POSTS', fmt(tableTotals.posts.value), `${fmt(tableTotals.posts.covered)} profiles with saved post counts`),
  collectedMetricCard('TOTAL FOLLOWERS', profileTotalMetric(tableTotals.followers, 'Total followers'), `Sum of saved follower counts across ${fmt(tableTotals.followers.covered)} profiles`),
  collectedMetricCard('TOTAL REEL VIEWS', profileTotalMetric(tableTotals.views, 'Total reel views'), `${fmt(tableTotals.views.covered)} reels with readable views`),
  collectedMetricCard('TOTAL REEL LIKES', profileTotalMetric(tableTotals.likes, 'Total reel likes'), `${fmt(tableTotals.likes.covered)} reels with readable likes`),
  collectedMetricCard('TOTAL REEL COMMENTS', profileTotalMetric(tableTotals.comments, 'Total reel comments'), `${fmt(tableTotals.comments.covered)} reels with readable comments`),
].join('')}${economicStatsHtml}</section>`;
const overviewAccountTotals = `<tfoot><tr><th scope="row">TOTALS<small class="cell-note">${fmt(tableTotals.profiles)} profiles</small></th><td>${fmt(tableTotals.countries)} countries<small class="cell-note">${fmt(tableTotals.countryCoverage)} profiles with a shared country</small></td><td>${fmt(tableTotals.joinedCoverage)} saved<small class="cell-note">Join-date records</small></td><td>${fmt(tableTotals.posts.value)}</td><td>${fmt(tableTotals.reelsFound)}</td><td>${fmt(tableTotals.reelsPrimary)}</td><td>${fmt(tableTotals.reelsAnalyzed)}</td><td>${profileTotalMetric(tableTotals.likes,'Total reel likes')}</td><td>${profileTotalMetric(tableTotals.comments,'Total reel comments')}</td><td>${profileTotalMetric(tableTotals.views,'Total reel views')}</td><td>${profileTotalMetric(tableTotals.followers,'Total followers')}</td></tr></tfoot>`;

const period = analysisPeriod((await readJson('analysis-period.json').catch(error => {
  if (error.code === 'ENOENT') return {};
  throw error;
})).latest_batch_at);
const periodDate = value => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(value));
const analysisPeriodLabel = period ? `<div class="analysis-period"><span>ANALYSIS PERIOD</span><strong><time datetime="${period.started_on}">${periodDate(period.started_on)}</time> &ndash; <time datetime="${period.ended_on}">${periodDate(period.ended_on)}</time></strong><small>${fmt(period.days)} calendar days · through the latest batch</small></div>` : '';
const overviewHtml = shell({ title: 'How dead is the internet? One reel at a time. · dedgram', description: 'Bot networks manufacture popularity by repeating the same content until it becomes reality.', base: '../', active: 'overview', content: `
  <section class="hero overview-hero"><div class="hero-copy"><div class="eyebrow">BOT CULTURE / PUBLIC SNAPSHOT</div><h1><span class="headline-line">How dead is the <em>internet?</em></span><br><span class="headline-line"><em>One reel at a time.</em></span></h1><p>Bot networks manufacture popularity by repeating the same content until it becomes reality. Buy the farm, choose the content or idea, and push it until it becomes public opinion.</p><div class="hero-actions"><a class="button primary" href="../profiles/">View all profiles</a>${analysisPeriodLabel}</div></div><div class="hero-count" aria-label="${fmt(overview.publicRecords)} profiles on record"><strong>${fmt(overview.publicRecords)}</strong><span>PROFILES ON RECORD</span></div></section>
  <div class="overview-jump" role="navigation" aria-label="Overview sections"><a href="#geography">Geography</a><a href="#activity">Activity</a><a href="#performance">Profile performance</a></div>
  <section class="metric-note"><span class="overline">ACTUAL STORED NUMBERS</span><h2>Saved profile and reel totals</h2><p>These totals cover the profiles in the performance table below. Hover over a compact total for the full stored number. Counts retain the precision captured from Instagram.</p></section>
  ${collectedMetricsHtml}
  ${countryExplorer}
  <section class="overview-grid"><div class="overview-pair">${countryChangePanel}${reelTimelineChart}</div><div class="overview-pair">${hashtagPanel}${captionWordSection}</div>${captionMatchSection}${bioWordSection}${bioMatchSection}${profilePhotoSection}${superalbumSection}${reusedCoverSection}<div class="overview-panel overview-reels-panel"><span class="overline">TOP REELS / TOP 10</span><h2>Most viewed reels</h2><p class="panel-foot">Based on view counts captured from Instagram.</p><div class="table-wrap"><table><thead><tr><th>REEL</th><th>PROFILE</th><th>POSTED ON</th><th>VIEWS</th><th>LIKES</th><th>COMMENTS</th></tr></thead><tbody>${overviewReelRows || '<tr><td colspan="6">No reel information is available yet.</td></tr>'}</tbody></table></div></div></section>
  <section class="overview-table" id="performance"><div class="section-head"><div><span class="overline">ANALYZED PROFILES</span><h2>Profile performance</h2><p>This table contains saved profile information and reel analysis. The post figure is the profile’s total post count; individual posts are not analyzed.</p></div></div><div class="table-wrap"><table><thead><tr><th>PROFILE</th><th>COUNTRY</th><th>JOINED INSTAGRAM</th><th>POSTS</th><th>REELS DISCOVERED</th><th>PRIMARY ANALYSIS</th><th>DEEP ANALYSIS</th><th>TOTAL REEL LIKES</th><th>TOTAL REEL COMMENTS</th><th>TOTAL REEL VIEWS</th><th>FOLLOWERS</th></tr></thead><tbody>${overviewAccountRows}</tbody>${overviewAccountTotals}</table></div></section>
  <section class="status-panels" aria-label="Profiles excluded from analysis"><div class="status-intro"><span class="overline">PROFILES NO LONGER AVAILABLE FOR ANALYSIS</span><p>These profiles were available during the initial scan. They were later found unavailable under the original username, age-restricted, or incorrectly identified, so they are kept as status records and excluded from the analysis totals below.</p></div><div class="status-panel-grid"><section class="status-panel"><span class="overline">DELETED OR RENAMED PROFILES</span><h3>Original username unavailable</h3><p>Collected first, then found unavailable under the original username. The account may have been deleted or the username may have changed.</p><div class="table-wrap"><table><thead><tr><th>USERNAME</th><th>COLLECTED ON</th><th>FLAGGED AS UNAVAILABLE</th></tr></thead><tbody>${overviewDeletedRows}</tbody></table></div></section><section class="status-panel"><span class="overline">AGE-RESTRICTED PROFILES</span><h3>Later became age-restricted</h3><p>Collected first, then found behind Instagram’s age restriction.</p><div class="table-wrap"><table><thead><tr><th>USERNAME</th><th>AGE REQUIREMENT</th><th>COLLECTED ON</th><th>FLAGGED AS AGE-RESTRICTED</th></tr></thead><tbody>${overviewAgeRestrictedRows}</tbody></table></div></section><section class="status-panel status-panel-full"><span class="overline">FALSE IDENTIFICATION</span><h3>Removed from the analysis set</h3><p>This capture did not provide enough evidence that the username represented a real Instagram profile.</p><div class="table-wrap"><table><thead><tr><th>USERNAME</th><th>COLLECTED ON</th><th>FLAGGED AS FALSE IDENTIFICATION</th><th>REASON</th></tr></thead><tbody>${overviewFalseIdentificationRows}</tbody></table></div></section></div></section>
  <p class="method-note">Totals are from the current saved snapshot, not a time series. Instagram's abbreviated K/M counts are kept where applicable; missing metrics are shown as unavailable.</p>` });
const overviewWithStatusBreakdown = overviewHtml.replace('</main>', `${profileStatusBreakdownHtml}</main>`);
const overviewAliasHtml = overviewWithStatusBreakdown
  .replace('href="../">View published profiles', 'href="../profiles/">View all profiles');
const overviewWithExclusionTerminology = overviewAliasHtml
  .replaceAll('PROFILES NO LONGER AVAILABLE FOR ANALYSIS', 'EXCLUDED AFTER INITIAL COLLECTION')
  .replaceAll('These profiles were available during the initial scan. They were later found unavailable under the original username, age-restricted, or incorrectly identified, so they are kept as status records and excluded from the analysis totals below.', 'These profiles were collected initially, then stopped from active analysis because they became unavailable under the original username, age-restricted, or were identified as false captures. Their original evidence is preserved as status records, but they are excluded from the analysis totals below.')
  .replaceAll('Collected first, then found unavailable under the original username.', 'Collected first, then excluded after the original username became unavailable.')
  .replaceAll('Collected first, then found behind Instagram', 'Collected first, then excluded after Instagram')
  .replaceAll('This capture did not provide enough evidence that the username represented a real Instagram profile.', 'This capture did not provide enough evidence that the username represented a real Instagram profile, so it was excluded after initial collection.');
const overviewHomeHtml = overviewWithExclusionTerminology.replaceAll('../', './');

const publicProfileHtml = (html) => html
  .replaceAll('PROFILE LEVEL RECORD', 'PROFILE SNAPSHOT')
  .replaceAll('PROFILE LEVEL COMPLETE', 'PROFILE INFORMATION SAVED')
  .replaceAll('PROFILE RECORD /', 'PROFILE PAGE /')
  .replaceAll('REEL DETAILS PENDING', 'DEEP ANALYSIS PENDING')
  .replaceAll('REEL URLS', 'REELS FOUND')
  .replaceAll('REEL RECORDS', 'REEL ANALYSIS')
  .replaceAll('Incomplete reel coverage', 'Some reels need more information')
  .replaceAll('completed deep analysis', 'full information')
  .replaceAll('Manual review needed', 'Some information is missing')
  .replaceAll('RESOLVED RECORD', 'EXCLUDED RECORD')
  .replaceAll('RESOLVED ', 'EXCLUDED AFTER INITIAL COLLECTION ')
  .replaceAll('RESOLUTION RECORD', 'EXCLUSION RECORD')
  .replaceAll('Collection resolved', 'Excluded from analysis')
  .replaceAll('Resolution status', 'Exclusion status')
  .replaceAll('RESOLUTION DETAILS', 'EXCLUSION DETAILS')
  .replaceAll('Why this record is finished', 'Why this record is excluded')
  .replaceAll('Resolution preserved', 'Initial collection preserved')
  .replaceAll('No further collection required', 'Collection stopped after initial capture')
  .replaceAll('This profile is included as a resolved record because its final state is known. It is not counted as an unfinished profile in the public catalog.', 'This profile was collected initially, then excluded from active analysis because its final state is known. The original evidence is preserved.')
  .replaceAll('resolution record', 'exclusion record')
  .replaceAll('Record details', 'More information')
  .replaceAll('Individual reel pages have not been scraped yet', 'The individual reels have not been analyzed yet')
  .replaceAll('the saved discovery JSON is ready for the next reel-details run', 'the saved reel list is ready for the next analysis')
  .replaceAll('href="../../">All profiles', 'href="../../profiles/">All profiles')
  .replaceAll('Profile-level record', 'Saved profile information')
  .replaceAll('profile-level record', 'saved profile information');

async function excludedSnapshotPage(excludedRecord, recordNumber) {
  const username = excludedRecord.username;
  const { profile, discovery, items } = snapshotData.get(username);
  const reels = discovery.reel.items || [];
  const savedItems = new Map(items.map((item) => [item.url, item]));
  const suspectedDeleted = excludedRecord.deletion_assessment?.status === 'suspected_deleted';
  const status = suspectedDeleted ? 'Suspected deleted' : excludedRecord.status;
  const reason = excludedRecord.resolution_note || 'This profile is unavailable and excluded from analysis.';
  const missingDetail = suspectedDeleted ? 'Unavailable — suspected profile deletion' : 'Unavailable — profile excluded from analysis';
  const savedMetric = (value) => numberMetric(value) === null ? esc(missingDetail) : esc(metric(value));
  const avatarFile = await localImage(`avatar-${username}.jpg`);
  const avatar = avatarFile ? `<img src="../../media/${esc(avatarFile)}" alt="Saved profile picture of @${esc(username)}" width="92" height="92">` : '<span aria-hidden="true">@</span>';
  const evidence = (excludedRecord.deletion_assessment?.checked_urls || []).map((url) => `<li>${external(url, url)}</li>`).join('');
  const rows = reels.map((reel) => {
    const item = savedItems.get(reel.url) || reel;
    return `<tr><td>${external(reel.url, reel.shortcode)}</td><td>${item.date ? esc(date(item.date, item.date_precision)) : esc(missingDetail)}</td><td>${item.caption ? esc(item.caption) : esc(missingDetail)}</td><td>${item.views ? savedMetric(item.views) : esc(item.grid_views_raw || missingDetail)}</td><td>${savedMetric(item.likes)}</td><td>${savedMetric(item.comments)}</td><td>${esc(missingDetail)}</td></tr>`;
  }).join('');
  return shell({ title: `@${username} · dedgram`, description: `Saved information and ${reels.length} discovered reel URLs for @${username}, excluded from analysis: ${status}.`, base: '../../', active: 'profile', profileKey: username, content: `
    <section class="profile-hero"><div class="profile-hero-top"><a class="back-link" href="../../profiles/">All profiles</a><span class="snapshot-label">LAST SAVED ${esc(date(profile.fetched_at))}</span></div><div class="profile-title-row"><div class="profile-avatar">${avatar}</div><div><div class="eyebrow">EXCLUSION RECORD / ${recordNumber}</div><h1>@${esc(username)}</h1>${profile.display_name ? `<p>${esc(profile.display_name)}</p>` : ''}</div><div class="profile-hero-link">${external(profile.url || instagram(username), 'Instagram profile', 'button secondary')}</div></div><div class="profile-meta"><span>UNAVAILABLE — ${esc(status)}</span><span>EXCLUDED FROM ANALYSIS</span><span>Manually reported ${esc(date(excludedRecord.observed_at))}</span></div></section>
    <section class="evidence-note"><span class="note-symbol">!</span><div><h2>${esc(status)} — analysis stopped</h2><p>${esc(reason)}</p><p>The figures below are historical saved data. These reels are excluded because the profile is unavailable; they are not completed analysis or pending work.</p>${evidence ? `<details><summary>Links checked manually by the user</summary><ul>${evidence}</ul></details>` : ''}</div></section>
    <section class="profile-stats" aria-label="Historical saved profile metrics"><div><span>FOLLOWERS</span><strong>${esc(metric(profile.followers_count))}</strong><small>Last saved count</small></div><div><span>FOLLOWING</span><strong>${esc(metric(profile.following_count))}</strong><small>Last saved count</small></div><div><span>POSTS</span><strong>${esc(metric(profile.posts_count))}</strong><small>Last saved count</small></div><div><span>REELS DISCOVERED</span><strong>${fmt(reels.length)}</strong><small>Saved URLs retained in discovery totals</small></div></section>
    <section class="profile-context"><div class="context-card"><span class="overline">SAVED ACCOUNT DETAILS</span><h2>Historical profile information</h2><dl class="account-facts">${field('Category', profile.category)}${field('Account based in', profile.account_based_in)}${field('Date joined', profile.date_joined)}${field('Former usernames', metric(profile.former_usernames_count))}${field('AI-generated label', profile.ai_generated_profile ? 'Shown on Instagram' : 'Not shown')}${field('Last profile scan', date(profile.fetched_at))}${field('Reel grid saved', date(discovery.reel.attempted_at))}${field('Availability', status)}${field('Assessment source', 'User manual check')}${field('Observed', date(excludedRecord.observed_at))}</dl></div><div class="context-card bio-card"><span class="overline">SAVED PROFILE BIO</span><h2>Bio</h2><p class="bio-text">${esc(profile.bio || 'No bio captured.')}</p>${profile.issues?.length ? `<ul>${profile.issues.map((issue) => `<li>${esc(issue)}</li>`).join('')}</ul>` : ''}</div></section>
    <section class="overview-table"><div class="section-head"><div><span class="overline">PRESERVED REEL URLS</span><h2>${fmt(reels.length)} discovered reels</h2><p>Saved values remain visible. Missing details are unavailable because the profile is suspected deleted.</p></div></div><div class="table-wrap"><table><thead><tr><th>REEL</th><th>DATE</th><th>CAPTION</th><th>SAVED VIEWS</th><th>SAVED LIKES</th><th>SAVED COMMENTS</th><th>STATUS</th></tr></thead><tbody>${rows}</tbody></table></div></section>
    <section class="downloads"><div><span class="overline">SOURCE FILES</span><h2>Preserved records</h2><p>Saved profile information, reel URLs, raw evidence and exclusion details.</p></div><div class="download-links">${files.map((name) => `<a href="../../downloads/${username}/${name}" ${name.endsWith('.json') || name.endsWith('.csv') ? 'download' : ''}>${esc(name)}</a>`).join('')}</div></section>` });
}

function excludedProfilePage(excludedRecord, recordNumber) {
  const resolved = excludedRecord;
  const status = resolved.status || 'Excluded after initial collection';
  const range = resolved.deletion_date_range || resolved.age_restriction;
  const reason = status === 'Deleted or username changed' ? (resolved.resolution_note || 'The original username was unavailable during the follow-up check. The account may have been deleted or the username may have changed.')
    : status === 'Age restricted' ? `Instagram access was age restricted to users ${resolved.minimum_age || 25}+.`
      : resolved.false_identification?.reason || 'Manual review concluded that this capture should not be treated as a confirmed Instagram profile.';
  const timing = range ? `${date(range.after_classified_at)} to ${date(range.before_first_unavailable_at || range.before_initial_blocked_or_failed_at)}` : date(resolved.observed_at);
  return shell({ title: `@${resolved.username} · dedgram`, description: `${status} resolution record for @${resolved.username}.`, base: '../../', active: 'profile', profileKey: resolved.username, content: `<section class="profile-hero"><div class="profile-hero-top"><a class="back-link" href="../../">All profiles</a><span class="snapshot-label">RESOLVED ${esc(date(resolved.observed_at))}</span></div><div class="profile-title-row"><div class="profile-avatar"><span aria-hidden="true">@</span></div><div><div class="eyebrow">RESOLUTION RECORD / ${recordNumber}</div><h1>@${esc(resolved.username)}</h1><p>${esc(status)}</p></div><div class="profile-hero-link">${external(instagram(resolved.username), 'Instagram profile', 'button secondary')}</div></div><div class="profile-meta"><span>RESOLVED RECORD</span><span>${esc(status)}</span><span>Observed ${esc(date(resolved.observed_at))}</span></div></section><section class="profile-stats" aria-label="Resolution status"><div><span>STATUS</span><strong>${esc(status)}</strong><small>Collection resolved</small></div><div><span>OBSERVED</span><strong>${esc(date(resolved.observed_at))}</strong><small>Status evidence</small></div><div><span>REEL DETAILS</span><strong>Not collected</strong><small>No further scrape required</small></div><div><span>PUBLIC RECORD</span><strong>Finished</strong><small>Resolution preserved</small></div></section><section class="profile-context"><div class="context-card"><span class="overline">02 / RESOLUTION DETAILS</span><h2>${esc(status)}</h2><dl class="account-facts">${field('Reason', reason)}${field('Observed', date(resolved.observed_at))}${field('Relevant interval', timing)}${field('Minimum age', resolved.minimum_age ? `${resolved.minimum_age}+` : null)}${field('Posts captured', resolved.posts_count)}${field('Date joined', resolved.date_joined)}</dl></div><div class="context-card bio-card"><span class="overline">EVIDENCE</span><h2>Why this record is finished</h2><p class="bio-text">${esc(reason)}</p>${resolved.profile_text ? `<p class="bio-text">Original captured profile text is preserved in the source record.</p>` : ''}</div></section><section class="evidence-note"><span class="note-symbol">i</span><div><h2>No further collection required</h2><p>This profile is included as a resolved record because its final state is known. It is not counted as an unfinished profile in the public catalog.</p></div></section>` });
}

async function profileLevelPage(published, profile, discovery, items, run, recordNumber) {
  const reels = discovery.reel.items || [];
  const reelDetails = items.filter((item) => item.kind === 'reel');
  const avatarFile = await localImage(`avatar-${published}.jpg`);
  const avatar = avatarFile ? `<img src="../../media/${avatarFile}" alt="Profile picture of @${published}" width="92" height="92">` : `<span aria-hidden="true">@</span>`;
  const currentUsername = profile.current_username && profile.current_username !== published ? profile.current_username : null;
  const gridComplete = discovery.reel?.complete === true;
  const gridAttempted = Boolean(discovery.reel?.attempted_at);
  const gridLabel = discovery.reel?.refresh_required ? 'Previous grid saved; refresh pending' : gridComplete ? 'Full grid confirmed' : gridAttempted ? 'Partial inventory; final count unknown' : 'Grid not scanned; count unknown';
  const gridNote = discovery.reel?.refresh_required ? `${fmt(reels.length)} previously discovered reel URLs are retained; a fresh scan is pending.` : gridComplete ? `${fmt(reels.length)} reel URLs are saved and counted.` : gridAttempted ? `${fmt(reels.length)} reel URLs are preserved from an incomplete scan. The final reel count is unknown. ${discovery.reel?.error || ''}` : 'Profile details and the exact post count are saved. Reel URL discovery has not started; the reel count is unknown.';
  const reelCountLabel = gridComplete || gridAttempted ? fmt(reels.length) : 'Not scanned';
  const stageLabel = gridComplete ? 'PROFILE AND REEL GRID COMPLETE' : 'PROFILE DETAILS COMPLETE';
  const nextStage = gridComplete ? 'REEL DETAILS PENDING' : 'REEL URL DISCOVERY PENDING';
  const gridVerified = gridComplete ? date(discovery.reel.attempted_at) : 'Not verified';
  const observationRows = savedReelRows(discovery, items).map(item => `<tr><td>${external(item.url, item.shortcode)}</td><td>${esc(metric(item.views))}</td><td>${esc(metric(item.likes))}</td><td>${esc(metric(item.comments))}</td><td>${esc(item.views?.source || 'Unavailable')}</td><td>${esc(date(item.views?.observed_at))}</td></tr>`).join('');
  const observations = observationRows ? `<section class="reels-section"><h2>Saved reel observations</h2><p>Saved values from any collection stage; missing values are unknown, not zero.</p><div class="table-wrap"><table><thead><tr><th>Reel</th><th>Views</th><th>Likes</th><th>Comments</th><th>Views source</th><th>Views observed</th></tr></thead><tbody>${observationRows}</tbody></table></div></section>` : '';
  return shell({ title: `@${published} · dedgram`, description: `Profile-level record and ${reels.length} saved reel URLs for @${published}.`, base: '../../', active: 'profile', profileKey: published, content: `<section class="profile-hero"><div class="profile-hero-top"><a class="back-link" href="../../">All profiles</a><span class="snapshot-label">SAVED ${esc(date(profile.fetched_at))}</span></div><div class="profile-title-row"><div class="profile-avatar">${avatar}</div><div><div class="eyebrow">PROFILE LEVEL RECORD / ${recordNumber}</div><h1>@${published}</h1>${currentUsername ? `<p>Current username: @${esc(currentUsername)}</p>` : profile.category ? `<p>${esc(profile.category)}</p>` : ''}</div><div class="profile-hero-link">${external(profile.url || instagram(published), 'Instagram profile', 'button secondary')}</div></div><div class="profile-meta"><span>${stageLabel}</span><span>${nextStage}</span><span>Collected ${esc(date(profile.fetched_at))}</span></div></section><section class="profile-stats" aria-label="Profile metrics"><div><span>FOLLOWERS</span><strong>${esc(metric(profile.followers_count))}</strong><small>Saved count</small></div><div><span>FOLLOWING</span><strong>${esc(metric(profile.following_count))}</strong><small>Profile header</small></div><div><span>POSTS</span><strong>${esc(metric(profile.posts_count))}</strong><small>Exact header count</small></div><div><span>REEL URLS</span><strong>${reelCountLabel}</strong><small>${gridLabel}</small></div></section><section class="profile-context"><div class="context-card"><span class="overline">02 / ACCOUNT DETAILS</span><h2>Profile level complete</h2><dl class="account-facts">${field('Category', profile.category)}${field('Account based in', profile.account_based_in)}${field('Date joined', profile.date_joined)}${currentUsername ? field('Current username', `@${currentUsername}`) : ''}${field('Last profile scan', date(profile.fetched_at))}${field('Reel grid verified', gridVerified)}${field('Collection run', `${run.status || 'Unknown'} · ${reelDetails.length}/${reels.length} reel details complete`)}</dl></div><div class="context-card bio-card"><span class="overline">PROFILE BIO</span><h2>What the account says</h2><p class="bio-text">${esc(profile.bio || 'No bio captured.')}</p></div></section><section class="evidence-note"><span class="note-symbol">i</span><div><h2>Reel-level analysis pending</h2><p>${gridNote} Individual reel details have not been collected. Finish reel URL discovery before starting reel-detail analysis.</p></div></section>${observations}<section class="downloads"><div><span class="overline">03 / SOURCE FILES</span><h2>Source files</h2><p>Original profile-level records and exports.</p></div><div class="download-links">${files.map((name) => `<a href="../../downloads/${published}/${name}" ${name.endsWith('.json') || name.endsWith('.csv') ? 'download' : ''}>${esc(name)}</a>`).join('')}</div></section>` });
}

async function zeroAwareProfileLevelPage(published, profile, discovery, items, run, recordNumber) {
  const html = await profileLevelPage(published, profile, discovery, items, run, recordNumber);
  if (discovery.reel?.complete !== true || (discovery.reel.items || []).length !== 0) return html;
  return html
    .replaceAll('REEL DETAILS PENDING', 'NO REELS FOUND')
    .replaceAll('Individual reel details have not been collected. Finish reel URL discovery before starting reel-detail analysis.', 'The completed reel scan found no reels; no reel-detail analysis applies.')
    .replaceAll('Reel-level analysis pending', 'No reels posted')
    .replaceAll('Individual reel pages have not been scraped yet; the saved discovery JSON is ready for the next reel-details run.', 'The completed reel scan found no reels posted; no reel-level analysis applies.');
}

const profilePages = [];
for (const published of publishedProfiles) {
  const profileInputs = Object.entries(buildContext.inputs.snapshot).filter(([name]) => name.startsWith(`${published}/`));
  const data = snapshotData.get(published);
  const imageNames = new Set([`avatar-${published}.jpg`, ...(data?.items || []).map(item => `${item.shortcode}.jpg`), ...(data?.discovery.reel?.items || []).map(item => `${item.shortcode}.jpg`), ...(data?.discovery.reel?.historical_items || []).map(item => `${item.shortcode}.jpg`)]);
  const imageInputs = [...imageNames].map(file => [file, mediaAliases[file] || file, Boolean(buildContext.inputs.snapshot[`media/${mediaAliases[file] || file}`])]);
  const key = digest(JSON.stringify([buildContext.inputs.template, publishedProfiles.indexOf(published), profileInputs, imageInputs, exclusionRecords.profiles?.[published]]));
  buildContext.pages[published] = key;
  const pageFile = `profiles/${published}/index.html`;
  if (buildContext.previous.pages?.[published] === key && buildContext.outputs[pageFile] && buildContext.outputs[pageFile] === buildContext.previous.outputs?.[pageFile]) {
    profilePages.push({ published, cached: true });
    continue;
  }
  const excludedRecord = exclusionRecords.profiles?.[published];
  if (excludedRecord && !retainedMetricSet.has(published)) {
    const recordNumber = String(publishedProfiles.indexOf(published) + 1).padStart(3, '0');
    const hasSavedData = excludedRecord.saved_data_available && snapshotData.has(published);
    profilePages.push({ published, html: hasSavedData ? await excludedSnapshotPage(excludedRecord, recordNumber) : excludedProfilePage(excludedRecord, recordNumber) });
    continue;
  }
  const { profile, discovery, items, run } = snapshotData.get(published);
  if (profile.username !== published || !Array.isArray(items)) throw new Error(`Published snapshot is incomplete for ${published}.`);
  if (profileLevelSet.has(published)) {
    profilePages.push({ published, html: await zeroAwareProfileLevelPage(published, profile, discovery, items, run, String(publishedProfiles.indexOf(published) + 1).padStart(3, '0')) });
    continue;
  }
  const reels = savedReelRows(discovery, items);
  if (reels.length !== discovery.reel.items.length) throw new Error(`Published reel records do not match the saved URL inventory for ${published}.`);
  const complete = reels.filter(isCompleteReel).length;
  const resolvedCount = reels.filter(isResolvedReel).length;
  const pendingItems = reels.filter((item) => item.status === 'pending' && !item.last_error);
  const retryCount = pendingItems.filter((item) => item.retry_review?.action === 'retry_reel_details').length;
  const review = reels.length - complete - resolvedCount - pendingItems.length;
  const avatarFile = await localImage(`avatar-${published}.jpg`);
  const avatar = avatarFile ? `<img src="../../media/${avatarFile}" alt="Profile picture of @${published}" width="92" height="92">` : `<span aria-hidden="true">@</span>`;
  const displayName = plainText(profile.display_name).trim();
  const profileIssues = (profile.issues || []).map((issue) => `<li>${esc(issue)}</li>`).join('');
  const reviewItems = reels.filter((item) => !isCompleteReel(item) && !isResolvedReel(item) && !pendingItems.includes(item));
  const resolvedItems = reels.filter(isResolvedReel);
  const reviewDetails = reviewItems.map((item) => {
    const missingReasons = (item.missing || []).map((missingField) => `${missingField}: ${item.missing_reasons?.[missingField] || 'No readable value was found.'}`);
    const reason = item.last_error || missingReasons.join('; ') || 'Record is incomplete and needs review.';
    return `<li><strong>${esc(item.shortcode)}:</strong> ${esc(reason)}</li>`;
  }).join('');
  const resolvedDetails = resolvedItems.map((item) => `<li><strong>${esc(item.shortcode)}:</strong> ${esc(item.status === 'metrics_unavailable' ? 'Metrics unavailable' : item.status === 'archived' ? 'Deleted / archived' : 'Age restricted')} · resolution recorded</li>`).join('');
  const collectionNote = reviewItems.length || resolvedItems.length || pendingItems.length ? `<section class="evidence-note"><span class="note-symbol">${reviewItems.length || pendingItems.length ? '!' : 'i'}</span><div><h2>${reviewItems.length || pendingItems.length ? 'Reel coverage' : 'Reel collection complete'}</h2><p>${fmt(complete)} of ${fmt(reels.length)} reels have completed deep analysis. ${fmt(resolvedItems.length)} resolved.${pendingItems.length ? ` ${fmt(pendingItems.length)} await deep analysis; ${fmt(retryCount)} were manually confirmed to exist and are ready for retry.` : ''} </p>${resolvedDetails ? `<ul>${resolvedDetails}</ul>` : ''}${reviewDetails ? `<ul>${reviewDetails}</ul><p>Incomplete records remain visible below and are labeled for manual review.</p>` : ''}</div></section>` : '';
  const reelCards = await Promise.all(reels.map(async (item, itemIndex) => {
    const thumb = await localImage(`${item.shortcode}.jpg`);
    const dateLabel = date(item.date, item.date_precision);
    const missing = (item.missing || []).map((missingField) => `<li><strong>${esc(missingField)}:</strong> ${esc(item.missing_reasons?.[missingField] || 'No readable value was found.')}</li>`).join('');
    const hashtags = (item.hashtags || []).map((tag) => `#${tag}`).join(' ') || 'None captured';
    const mentions = (item.mentions || []).map((tag) => `@${tag}`).join(' ') || 'None captured';
    const itemError = item.last_error ? `<li><strong>Collection error:</strong> ${esc(item.last_error)}</li>` : '';
    const statusLabel = item.status === 'complete' ? 'Deep analysis complete' : item.status === 'archived' ? 'Deleted / archived' : item.status === 'age_restricted' ? 'Age restricted - review required' : item.status === 'metrics_unavailable' ? 'Metrics unavailable' : item.status === 'pending' ? (item.retry_review?.action === 'retry_reel_details' ? 'Deep analysis retry pending' : hasPrimaryAnalysis(item) ? 'Primary analysis complete' : 'Primary analysis pending') : 'Needs review';
    const statusClass = item.status === 'complete' ? 'complete' : isResolvedReel(item) ? 'resolved' : item.status === 'pending' ? 'pending' : 'review';
    const accessNote = needsAccessReview(item) ? `<li>${esc(item.access_review?.reason || item.extraction_review || 'Access restriction requires manual review.')}</li>` : '';
    const warning = !isResolvedReel(item) && (missing || itemError || accessNote) ? `<div class="reel-warning"><strong>Manual review needed</strong><ul>${itemError}${accessNote}${missing}</ul></div>` : '';
    return `<article class="reel-card" data-reel-card data-status="${esc(item.status)}" data-date="${esc(item.date || '')}" data-views="${Number.isFinite(item.views?.value) ? item.views.value : -1}"><div class="reel-visual">${thumb ? `<img src="../../media/${esc(thumb)}" alt="Thumbnail for reel ${esc(item.shortcode)}" loading="lazy">` : `<span class="visual-placeholder">NO IMAGE</span>`}<span class="reel-index">${String(itemIndex + 1).padStart(2, '0')} / ${String(reels.length).padStart(2, '0')}</span><span class="reel-status ${statusClass}">${statusLabel}</span></div><div class="reel-content"><div class="reel-top"><span class="reel-date">${esc(dateLabel)}${item.date_precision === 'day' ? ' Â· date only' : ''}</span>${external(item.url, 'Open reel', 'reel-link')}</div><h3>${esc(item.shortcode)}</h3><p class="reel-caption">${esc(item.caption || 'No caption captured.')}</p><div class="reel-metrics"><div><span>VIEWS</span><strong>${esc(metric(item.views))}</strong></div><div><span>LIKES</span><strong>${esc(metric(item.likes))}</strong></div><div><span>COMMENTS</span><strong>${esc(metric(item.comments))}</strong></div></div>${warning}<details class="reel-details"><summary>Record details <span aria-hidden="true">+</span></summary><dl>${field('Reel URL', item.url)}${item.retry_review ? field('Availability', 'Exists; manually confirmed by user') + field('Analysis', item.status === 'pending' ? 'Ready for retry' : statusLabel) + field('Availability checked', date(item.deletion_check?.checked_at)) : ''}${field('Published date precision', item.date_precision || 'Unavailable')}${item.manual_verification?.date ? field('Date manually checked by', 'User') + field('Date check recorded', date(item.manual_verification.date.verified_at)) : ''}${field('Views source', item.views?.source)}${field('Views observed', item.views?.observed_at ? date(item.views.observed_at) : null)}${field('Grid views label', item.grid_views_raw)}${field('Likes source', item.likes?.source)}${field('Comments source', item.comments?.source)}${field('Likes observed', item.likes?.observed_at ? date(item.likes.observed_at) : null)}${field('Comments observed', item.comments?.observed_at ? date(item.comments.observed_at) : null)}${item.analysis_resolution ? field('Metric availability', item.analysis_resolution.reason) : ''}${item.reshares ? field('Reshares', metric(item.reshares)) + field('Reshares source', item.reshares.source) : ''}${item.likes_visibility ? field('Like count visibility', item.likes_visibility) : ''}${field('Fetched', item.fetched_at ? date(item.fetched_at) : null)}${field('Hashtags', hashtags)}${field('Mentions', mentions)}${field('Thumbnail URL', item.thumbnail_url)}${field('Shares', item.shares ? metric(item.shares) : null)}${field('Saves', item.saves ? metric(item.saves) : null)}${field('Media URL', item.media_url)}${field('Primary analysis', hasPrimaryAnalysis(item) ? 'Complete' : 'Pending')}${field('Deep analysis', statusLabel)}</dl></details></div></article>`;
  }));
  const recordNumber = String(publishedProfiles.indexOf(published) + 1).padStart(3, '0');
  let profileHtml = shell({ title: `@${published} Â· dedgram`, description: `Saved profile details and ${reels.length} reel records for @${published}.`, base: '../../', active: 'profile', profileKey: published, content: `<section class="profile-hero"><div class="profile-hero-top"><a class="back-link" href="../../">All profiles</a><span class="snapshot-label">SAVED ${esc(date(profile.fetched_at))}</span></div><div class="profile-title-row"><div class="profile-avatar">${avatar}</div><div><div class="eyebrow">PROFILE RECORD / ${recordNumber}</div><h1>@${published}</h1>${displayName ? `<p>${esc(displayName)}</p>` : ''}</div><div class="profile-hero-link">${external(profile.url || instagram(published), 'Instagram profile', 'button secondary')}</div></div><div class="profile-meta"><span>${esc(profile.category || 'Category unavailable')}</span><span>${profile.ai_generated_profile ? 'AI-generated profile' : 'AI label not shown'}</span><span>Collected ${esc(date(profile.fetched_at))}</span></div></section><section class="profile-stats" aria-label="Profile metrics"><div><span>FOLLOWERS</span><strong>${esc(metric(profile.followers_count))}</strong><small>Saved count</small></div><div><span>FOLLOWING</span><strong>${esc(metric(profile.following_count))}</strong><small>Profile header</small></div><div><span>POSTS</span><strong>${esc(metric(profile.posts_count))}</strong><small>Saved count</small></div><div><span>REELS</span><strong>${fmt(reels.length)}</strong><small>Full grid confirmed</small></div></section><section class="profile-context"><div class="context-card"><span class="overline">02 / ACCOUNT DETAILS</span><h2>Account details</h2><dl class="account-facts">${field('Category', profile.category)}${field('Account based in', profile.account_based_in)}${field('Date joined', profile.date_joined)}${field('Former usernames', metric(profile.former_usernames_count))}${field('AI-generated label', profile.ai_generated_profile ? 'Shown on Instagram' : 'Not shown')}${field('Last profile scan', date(profile.fetched_at))}${field('Reel grid verified', date(discovery.reel.attempted_at))}${field('Collection run', `${run.status || 'Unknown'} Â· ${complete}/${reels.length} reels with deep analysis complete`)}</dl></div><div class="context-card bio-card"><span class="overline">PROFILE BIO</span><h2>Bio</h2><p class="bio-text">${esc(profile.bio || 'No bio captured.')}</p></div></section>${collectionNote}${profileIssues ? `<section class="evidence-note"><span class="note-symbol">i</span><div><h2>Source note</h2><ul>${profileIssues}</ul><p>These notes come from the saved collection record.</p></div></section>` : ''}<section class="reels-section" id="reels"><div class="section-head"><div><span class="overline">03 / REEL RECORDS</span><h2>${fmt(reels.length)} reels</h2><p>${fmt(complete)} complete · ${fmt(resolvedCount)} resolved${pendingItems.length ? ` · ${fmt(pendingItems.length)} pending (${fmt(retryCount)} retries)` : ''} · Metrics retain Instagram's displayed precision.</p></div><div class="reel-controls"><div class="control-field"><label for="reel-search">Search reels</label><input id="reel-search" type="search" placeholder="Shortcode or caption" autocomplete="off"></div><div class="control-field"><label for="reel-filter">Show</label><select id="reel-filter"><option value="all">All records</option><option value="complete">Deep analysis complete</option><option value="resolved">Resolved</option><option value="pending">Deep analysis pending</option><option value="review">Needs review</option></select></div><div class="control-field"><label for="reel-sort">Sort</label><select id="reel-sort"><option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="views">Most views</option></select></div></div></div><div class="directory-toolbar"><span id="reel-count">${fmt(reels.length)} reels shown</span><span>SAVED SNAPSHOT</span></div><div class="reel-grid" id="reel-grid">${reelCards.join('')}</div><p class="empty-state" id="reel-empty" hidden>No reels match those filters.</p></section><section class="downloads"><div><span class="overline">04 / SOURCE FILES</span><h2>Source files</h2><p>Original records and exports.</p></div><div class="download-links">${files.map((name) => `<a href="../../downloads/${published}/${name}" ${name.endsWith('.json') || name.endsWith('.csv') ? 'download' : ''}>${esc(name)}</a>`).join('')}</div></section>` });
  const inventory = discovery.reel?.inventory_reconciliation;
  if (inventory && Number.isInteger(inventory.verified_current_reels) && Number.isInteger(inventory.archived_reels)) {
    profileHtml = profileHtml.replace('Full grid confirmed',
      `${fmt(inventory.verified_current_reels)} verified in the current grid + ${fmt(inventory.archived_reels)} archived`);
  }
  if (!discovery.reel?.complete) {
    const notice = '<section class="evidence-note"><div><h2>Reel scan unfinished</h2><p>These are saved reel URLs, not a confirmed total for this account. The saved details below remain available.</p></div></section>';
    profileHtml = profileHtml.replace('Full grid confirmed', 'Saved URLs; scan unfinished')
      .replace('Reel grid verified', 'Reel scan last attempted')
      .replace('<section class="reels-section"', notice + '<section class="reels-section"');
  }
  const retainedNotice = retainedMetricSet.has(published) ? `<section class="evidence-note"><div><h2>Unavailable account ? saved metrics retained for analysis</h2><p>${esc(exclusionRecords.profiles[published].resolution_note)}</p><p>Previously captured numbers remain in historical engagement totals. Missing values are unknown, not zero. Further collection and retries are stopped.</p></div></section>` : '';
  profilePages.push({ published, html: retainedNotice ? profileHtml.replace('<section class="reels-section"', retainedNotice + '<section class="reels-section"') : profileHtml });
}

const desired = new Set();
const emit = async (name, value) => { desired.add(name); await writeChanged(join(output, name), value); };
const copy = async (name, input) => {
  desired.add(name);
  const sourceName = input.startsWith(source) ? input.slice(source.length + 1).replaceAll('\\', '/') : null;
  if (sourceName && buildContext.inputs.snapshot[sourceName] === buildContext.outputs[name]) return;
  await copyChanged(input, join(output, name));
};
await mkdir(join(output, 'assets'), { recursive: true });
await mkdir(join(output, 'media'), { recursive: true });
await mkdir(join(output, 'overview'), { recursive: true });
await mkdir(join(output, 'profiles'), { recursive: true });
await emit('index.html', overviewHomeHtml);
await emit('overview/index.html', overviewWithExclusionTerminology);
await emit('profiles/index.html', publicCatalogHtml);
for (const page of profilePages) {
  if (!page.cached) console.log(`Writing changed profile @${page.published}`);
  await mkdir(join(output, 'profiles', page.published), { recursive: true });
  await mkdir(join(output, 'downloads', page.published), { recursive: true });
  if (page.cached) desired.add(`profiles/${page.published}/index.html`);
  else await emit(`profiles/${page.published}/index.html`, publicProfileHtml(page.html));
  if (!excludedSet.has(page.published) || (snapshotData.has(page.published) && exclusionRecords.profiles?.[page.published]?.saved_data_available)) {
    for (const file of files) {
      if (file === 'items.json') await emit(`downloads/${page.published}/${file}`, JSON.stringify(snapshotData.get(page.published).items, null, 2) + '\n');
      else await copy(`downloads/${page.published}/${file}`, join(source, page.published, file));
    }
  }
}
for (const file of ['site.css', 'site.js', 'favicon.svg', 'share-card.png']) await copy(`assets/${file}`, join(root, 'src', file));
const mediaFiles = (await readdir(join(source, 'media'))).filter(file => file.startsWith('avatar-') || publishedCoverFiles.has(file));
for (let start = 0; start < mediaFiles.length; start += 12) {
  await Promise.all(mediaFiles.slice(start, start + 12).map(file => copy(`media/${file}`, join(source, 'media', file))));
}
console.log(`Built ${output}: ${index.profile_keys.length} indexed profiles, ${publishedProfiles.length} published profiles.`);

for (const name of Object.keys(buildContext.outputs)) if (!desired.has(name)) await rm(join(output, name), { force: true });
console.log(`${profilePages.filter(page => !page.cached).length} profile pages rendered; ${profilePages.filter(page => page.cached).length} reused.`);
