import { digest, json, save, tree, putMedia } from '../lib/incremental.mjs';
import { readOriginalProfilePicture, downloadProfilePicture, writeOriginalProfilePicture } from '../../collector/src/profile-picture.mjs';
import { copyFile, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeReelDate } from '../lib/reel-date.mjs';
import { mergeReelGridHistory, retainCountryChanges, retainProfileObservations, retainReelObservations, savedReelRows } from '../lib/saved-observations.mjs';
import { hasCompleteReelCoverage } from '../lib/profile-totals.mjs';
import { writeReport } from '../../collector/src/report.mjs';

async function optionalJson(file, fallback) {
  try { return JSON.parse(await readFile(file, 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return fallback; throw error; }
}

async function savedHistory(directory) {
  let entries;
  try { entries = await readdir(join(directory, 'history'), { withFileTypes: true }); }
  catch (error) { if (error.code === 'ENOENT') return []; throw error; }
  const names = entries.filter(e => e.isDirectory()).map(e => e.name).sort((a, b) =>
    b.slice(0, 24).localeCompare(a.slice(0, 24)) || Number(b.includes('-after')) - Number(a.includes('-after')) || b.localeCompare(a));
  const history = [];
  for (const name of names) {
    const base = join(directory, 'history', name);
    history.push({ source: `collector/history/${name}`, profile: await optionalJson(join(base, 'profile.json'), null),
      items: await optionalJson(join(base, 'items.json'), []) });
  }
  return history;
}

const site = resolve(process.env.DEDGRAM_SITE || resolve(dirname(fileURLToPath(import.meta.url)), '..'));
const repo = resolve(site, '..');
const snapshot = join(site, 'snapshot');
const offline = process.argv.includes('--offline');
const force = process.argv.includes('--full');
const refreshMedia = process.argv.includes('--refresh-media');
const cacheFile = join(site, '.cache', 'sync.json');
const cache = await json(cacheFile);
const memo = cache.memo || {};
const implementation = digest(JSON.stringify(await tree(resolve(dirname(fileURLToPath(import.meta.url)), '../lib'))) + await readFile(fileURLToPath(import.meta.url), 'utf8') + await readFile(new URL('../../collector/src/report.mjs', import.meta.url), 'utf8') + await readFile(new URL('../../collector/src/model.mjs', import.meta.url), 'utf8') + await readFile(new URL('../../collector/src/profile-picture.mjs', import.meta.url), 'utf8'));
const nextProfiles = {};
let updated = 0;

const retainedSnapshot = process.argv.find(arg => arg.startsWith('--retain-from='))?.slice('--retain-from='.length);
const usernameAliases = {};
const sourceUsername = (username) => Object.entries(usernameAliases).find(([, current]) => current === username)?.[0] || username;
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
  'edlt.shox',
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
const excludedProfiles = ['hnvx.07', 'prime_senchui', 'vlad.aep_', 'nxx._.nmercy', 'dexea.100k', 'igpostinggang', 'rzk.mp4', 'renyajichu', 'hammergag', 'caodogsfofo', 'back', '41.3k', 'short_vibesz', 'oooiway', 'zuxxie.pov', 'extreme.laugh8', 'iron_block2', 'memes.fatafat', 'waytoway__', 'luffytheegear5', 'chir.eze', 'dinosaur.24252627', 'ig_tarraaa', '7sky_vfx', 'jojo_audianc3_'];
const files = ['profile.json', 'discovery.json', 'items.json', 'run.json', 'profile.csv', 'items.csv', 'report.html'];
const sourceCatalog = JSON.parse(await readFile(join(repo, 'data', 'database', 'profiles', 'index.json'), 'utf8'));
const catalog = {
  ...sourceCatalog,
  profile_keys: sourceCatalog.profile_keys.map((username) => usernameAliases[username] || username)
};
if (!Array.isArray(catalog.profile_keys)) throw new Error('The profile catalog must contain a profile_keys array.');
const publishedProfiles = catalog.profile_keys;
await save(join(snapshot, 'index.json'), catalog);
const excludedRecords = {};
for (const username of [...excludedProfiles, ...retainedMetricProfiles]) {
  const profile = JSON.parse(await readFile(join(repo, 'data', 'database', 'profiles', `profile-${username}.json`), 'utf8'));
  excludedRecords[username] = {
    username,
    status: ['deleted', 'deleted_or_username_changed'].includes(profile.account_status) ? 'Deleted or username changed' : profile.status,
    observed_at: profile.account_status_observed_at || profile.last_fetched_at,
    last_fetched_at: profile.last_fetched_at || profile.fetched_at,
    profile_text: profile.profile_text || null,
    bio: profile.bio || null,
    country: profile.country || null,
    date_joined: profile.date_joined || null,
    posts_count: profile.posts_count || null,
    deletion_date_range: profile.deletion_date_range || null,
    age_restriction: profile.age_restriction || null,
    minimum_age: profile.minimum_age || profile.age_restriction?.minimum_age || null,
    false_identification: profile.false_identification || null,
    resolution_note: profile.resolution_note || null,
    saved_data_available: profile.saved_data_available || false,
    deletion_assessment: profile.deletion_assessment || null,
    reason: profile.resolution_note || profile.last_error || null,
    exclusion: profile.exclusion || null,
    excluded_from_collection: Boolean(profile.excluded_from_collection),
    retained_metrics_in_analysis: Boolean(profile.retained_metrics_in_analysis)
  };
}
await save(join(snapshot, 'resolutions.json'), { schema_version: 1, profiles: excludedRecords });
const mediaDir = join(snapshot, 'media');
await mkdir(mediaDir, { recursive: true });
const mediaAliases = await optionalJson(join(snapshot, 'media-aliases.json'), {});
const presentMedia = new Set(await readdir(mediaDir));
const images = [];
const gridCovers = new Map();
for (const [profileIndex, username] of publishedProfiles.entries()) {
  const source = join(repo, 'collector', 'data', sourceUsername(username));
  const input = digest(JSON.stringify(await tree(source, memo, '', (name, directory) => directory ? name === 'covers' || name === 'history' || name.startsWith('history/') : files.includes(name) || ['covers.json', 'profile.jpg', 'profile-picture.json'].includes(name) || (name.startsWith('history/') && /\/(profile|items)\.json$/.test(name)) || (name.startsWith('covers/') && /\.jpg$/i.test(name)))) + implementation + (retainedSnapshot ? JSON.stringify(await tree(join(retainedSnapshot, username), memo)) : '') + offline);
  const previous = cache.profiles?.[username];
  const output = digest(JSON.stringify(await tree(join(snapshot, username), memo)));
  if (!force && !refreshMedia && previous?.input === input && previous.output === output && (previous.images || []).every(file => presentMedia.has(mediaAliases[file] || file))) {
    nextProfiles[username] = previous;
    continue;
  }
  updated++;
  const reason = force ? 'full refresh requested' : refreshMedia ? 'media refresh requested' : !previous ? 'no saved sync baseline'
    : previous.input !== input ? cache.implementation !== implementation ? 'sync implementation changed' : 'collector inputs changed'
    : previous.output !== output ? 'snapshot files changed' : 'saved image missing';
  console.log(`Sync @${username}: ${reason} (${profileIndex + 1}/${publishedProfiles.length} catalog entries checked)`);
  const coverRecords = await optionalJson(join(source, 'covers.json'), []);
  for (const { shortcode, url, cover_file } of coverRecords) {
    if (!/^[\w-]+$/.test(shortcode || '') || cover_file !== `${shortcode}.jpg`) continue;
    try { await putMedia(mediaDir, cover_file, await readFile(join(source, 'covers', cover_file)), mediaAliases); }
    catch (error) { if (error.code === 'ENOENT') continue; throw error; }
    gridCovers.set(shortcode, { username, shortcode, url });
  }
  const previousProfile = await optionalJson(join(snapshot, username, 'profile.json'), null);
  const previousItems = await optionalJson(join(snapshot, username, 'items.json'), []);
  const previousGrid = (await optionalJson(join(snapshot, username, 'discovery.json'), {})).reel;
  const retained = retainedSnapshot ? {
    source: 'retained_website_snapshot',
    profile: await optionalJson(join(retainedSnapshot, username, 'profile.json'), null),
    items: await optionalJson(join(retainedSnapshot, username, 'items.json'), []),
    grid: (await optionalJson(join(retainedSnapshot, username, 'discovery.json'), {})).reel
  } : null;
  const snapshots = [{ source: 'previous_website_snapshot', profile: previousProfile, items: previousItems, grid: previousGrid }];
  if (retained) snapshots.push(retained);
  const history = await savedHistory(source);
  await mkdir(join(snapshot, username), { recursive: true });
  for (const file of files) {
    if (file === 'profile.json' || file === 'profile.csv' || file === 'items.json') continue;
    if (file === 'discovery.json') {
      try { await copyFile(join(source, file), join(snapshot, username, file)); }
      catch (error) {
        if (error.code !== 'ENOENT') throw error;
        await writeFile(join(snapshot, username, file), JSON.stringify({ reel: { items: [], complete: false, error: 'Grid has not been scanned.', attempted_at: null } }, null, 2) + '\n');
      }
      continue;
    }
    await copyFile(join(source, file), join(snapshot, username, file));
  }
  const sourceProfile = await optionalJson(join(source, 'profile.json'), null);
  if (!sourceProfile && !excludedProfiles.includes(username)) {
    throw new Error(`Missing collector profile.json for @${username}.`);
  }
  const unavailableProfile = sourceProfile || {
    username,
    url: `https://www.instagram.com/${username}/`,
    fetched_at: null,
    issues: [(await optionalJson(join(source, 'run.json'), {})).error || 'Instagram profile was unavailable before profile data could be collected.']
  };
  const profile = retainProfileObservations(unavailableProfile,
    [...history, ...snapshots].map(h => ({ record: h.profile, source: h.source })));
  const countryChanges = retainCountryChanges(unavailableProfile, previousProfile);
  if (countryChanges.length) profile.country_changes = countryChanges;
  profile.username = username;
  await writeFile(join(snapshot, username, 'profile.json'), JSON.stringify(profile, null, 2) + '\n', 'utf8');
  const profileCsv = await readFile(join(source, 'profile.csv'), 'utf8');
  const profileCsvLines = profileCsv.split(/\r?\n/);
  if (profileCsvLines[1]) profileCsvLines[1] = profileCsvLines[1].replace(/^"[^"]*"/, JSON.stringify(username));
  await writeFile(join(snapshot, username, 'profile.csv'), profileCsvLines.join('\n'), 'utf8');
  const discovery = await optionalJson(join(snapshot, username, 'discovery.json'), {});
  if (!discovery.reel || typeof discovery.reel !== 'object') {
    discovery.reel = { items: [], complete: false, error: 'Grid has not been scanned.', attempted_at: null };
  }
  discovery.reel = mergeReelGridHistory(discovery.reel, snapshots.map(s => s.grid));
  const grids = new Map([...(discovery.reel.historical_items || []), ...discovery.reel.items].map(item => [item.url, item]));
  const candidates = new Map();
  for (const saved of [...history, ...snapshots]) {
    for (const record of saved.items) {
      if (!candidates.has(record.url)) candidates.set(record.url, []);
      candidates.get(record.url).push({ record, source: saved.source });
    }
  }
  const currentItems = JSON.parse(await readFile(join(source, 'items.json'), 'utf8'));
  const currentUrls = new Set(currentItems.map(item => item.url));
  const retainedUrls = new Set(snapshots.flatMap(s => s.items.map(item => item.url)));
  for (const [url, saved] of candidates) if (!currentUrls.has(url) && (grids.has(url) || retainedUrls.has(url))) {
    currentItems.push(saved[0].record);
  }
  const items = currentItems.map(item => retainReelObservations(normalizeReelDate(item), candidates.get(item.url) || [],
    grids.get(item.url), discovery.reel?.attempted_at));
  if (hasCompleteReelCoverage(discovery.reel, items)
    || snapshots.some(s => s.grid?.previously_completed_analysis
      || (!discovery.reel.historical_items?.length || s.grid?.items?.length) && hasCompleteReelCoverage(s.grid, s.items))) {
    discovery.reel.previously_completed_analysis = true;
  }
  await writeFile(join(snapshot, username, 'discovery.json'), JSON.stringify(discovery, null, 2) + '\n', 'utf8');
  await writeFile(join(snapshot, username, 'items.json'), JSON.stringify(items, null, 2) + '\n', 'utf8');
  // Regenerate exports from the same retained observations used by the website.
  await writeReport({ base: join(snapshot, username), csv: join(snapshot, username, 'items.csv'),
    profileCsv: join(snapshot, username, 'profile.csv'), report: join(snapshot, username, 'report.html') }, profile, discovery,
    [...items.filter(item => item.kind !== 'reel'), ...savedReelRows(discovery, items, { includeHistory: true })],
    await optionalJson(join(source, 'run.json'), {}));
  images.push({ file: `avatar-${username}.jpg`, url: profile.profile_picture_url, avatarUsername: username });
  const originalPhoto = await readOriginalProfilePicture(join(source, 'profile.jpg'));
  if (originalPhoto) await putMedia(mediaDir, `avatar-${username}.jpg`, originalPhoto.bytes, mediaAliases);
  images.push(...items.filter((item) => item.kind === 'reel' && /^[\w-]+$/.test(item.shortcode))
    .map((item) => ({ file: `${item.shortcode}.jpg`, url: item.thumbnail_url })));
  nextProfiles[username] = { input, images: [...coverRecords.map(record => record.cover_file).filter(file => /^[\w-]+\.jpg$/.test(file || '')), ...(profile.profile_picture_url ? [`avatar-${username}.jpg`] : []), ...items.filter(item => item.thumbnail_url && /^[\w-]+$/.test(item.shortcode)).map(item => `${item.shortcode}.jpg`)], output: digest(JSON.stringify(await tree(join(snapshot, username), memo))) };
}
for (const previousUsername of Object.keys(usernameAliases)) {
  await rm(join(snapshot, previousUsername), { recursive: true, force: true });
}
const previousGridCovers = await optionalJson(join(snapshot, 'reel-covers.json'), []);
const publishedNames = new Set(publishedProfiles);
for (const record of previousGridCovers) {
  if (publishedNames.has(record.username) && !gridCovers.has(record.shortcode)) gridCovers.set(record.shortcode, record);
}
await save(join(snapshot, 'reel-covers.json'), [...gridCovers.values()].sort((a, b) => a.shortcode.localeCompare(b.shortcode)));
let saved = 0;
let failed = 0;
for (let i = 0; !offline && i < images.length; i += 6) {
  await Promise.all(images.slice(i, i + 6).map(async ({ file, url, avatarUsername }) => {
    if (gridCovers.has(file.slice(0, -4))) return;
    if (!refreshMedia) {
      try { await readFile(join(mediaDir, mediaAliases[file] || file)); return; }
      catch (error) { if (error.code !== 'ENOENT') throw error; }
    }
    if (!url) { failed++; return; }
    try {
      if (avatarUsername) {
        const bytes = await downloadProfilePicture(url);
        await writeOriginalProfilePicture(join(repo, 'collector', 'data', sourceUsername(avatarUsername), 'profile.jpg'), bytes,
          { source_url: url, acquired_via: 'website_image_download' });
        await putMedia(mediaDir, file, bytes, mediaAliases);
        saved++;
        return;
      }
      const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
      if (!response.ok || !response.headers.get('content-type')?.startsWith('image/')) throw new Error(`HTTP ${response.status}`);
      await putMedia(mediaDir, file, Buffer.from(await response.arrayBuffer()), mediaAliases);
      saved++;
    } catch (error) {
      failed++;
      console.warn(`Could not refresh ${file}: ${error.message}`);
    }
  }));
}
console.log(`Snapshot updated: ${catalog.profile_keys.length} profiles, ${publishedProfiles.length} published records (${excludedProfiles.length} excluded after initial collection), ${saved} images saved, ${failed} unavailable.`);

await save(join(snapshot, 'media-aliases.json'), mediaAliases);
await save(cacheFile, { implementation, profiles: nextProfiles, memo });
console.log(`${updated} changed profiles; ${publishedProfiles.length - updated} unchanged. Preparing cover analysis.`);
const { deduplicateCovers } = await import('./deduplicate-cover.mjs');
await deduplicateCovers(snapshot);
const { prepareText } = await import('./prepare-text.mjs');
await prepareText(site);
console.log('Next: npm run build, then npm run serve.');
