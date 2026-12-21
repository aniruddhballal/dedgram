import { readdir, readFile, mkdir, rename, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { randomUUID, randomInt } from 'node:crypto';

const json = async (file, fallback) => {
  try { return JSON.parse(await readFile(file, 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return fallback; throw error; }
};

export const groupNameKey = name => String(name || '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
function similarName(a, b) {
  a = groupNameKey(a); b = groupNameKey(b);
  if (!a || !b) return false;
  if (a === b) return true;
  if (Math.min(a.length, b.length) < 4) return false;
  const pairs = value => { const result = new Map(); for (let i = 0; i < value.length - 1; i++) { const p = value.slice(i, i + 2); result.set(p, (result.get(p) || 0) + 1); } return result; };
  const left = pairs(a), right = pairs(b);
  let matches = 0;
  for (const [pair, count] of left) matches += Math.min(count, right.get(pair) || 0);
  return 2 * matches / (a.length + b.length - 2) >= 0.8;
}

export async function coverCatalog(repo) {
  const root = join(repo, 'collector', 'data');
  const entries = await readdir(root, { withFileTypes: true });
  const records = new Map();
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (!entry.isDirectory()) continue;
    const base = join(root, entry.name);
    let available;
    try { available = new Set(await readdir(join(base, 'covers'))); }
    catch (error) { if (error.code === 'ENOENT') continue; throw error; }
    const manifest = await json(join(base, 'covers.json'), []);
    const known = new Map(manifest.map(row => [row.shortcode, row]));
    for (const file of [...available].sort()) {
      if (!/^[A-Za-z0-9_-]+\.jpg$/.test(file)) continue;
      const id = file.slice(0, -4);
      if (records.has(id)) continue;
      records.set(id, { id, username: entry.name, url: `https://www.instagram.com/reel/${id}/`,
        sourceUrl: known.get(id)?.cover_url || null,
        file: join(base, 'covers', file), relativeFile: `collector/data/${entry.name}/covers/${file}` });
    }
  }
  return [...records.values()];
}

export async function manualCoverStore(records, file, { similarity } = {}) {
  const byId = new Map(records.map(record => [record.id, record]));
  const existing = await json(file, null);
  let state = existing || { schema_version: 1, revision: 0, groups: [], active: null };
  const savedBrowseOrder = state.browsing ? state.browseContext?.order : null;
  let displayOrder = savedBrowseOrder && ['catalog', 'creator', ...(similarity ? ['similarity'] : [])].includes(savedBrowseOrder)
    ? savedBrowseOrder : similarity ? 'similarity' : state.order || 'creator';
  let pageOverride = null;
  if (state.schema_version !== 1 || !Array.isArray(state.groups)) throw new Error('Unsupported manual cover mapping file.');
  let queue = Promise.resolve();
  const completed = value => new Set([...value.groups.flatMap(group => group.members), ...(value.miscellaneous || []).map(row => row.id)]);
  const assigned = value => new Set([...completed(value), ...(value.drafts || []).flatMap(group => group.members)]);
  const park = value => {
    if (value.active && (value.active.name || value.active.members.length > 1)) {
      value.drafts = [...(value.drafts || []), value.active];
    }
    value.active = null;
  };
  const choose = value => {
    if (value.active || value.browsing) return;
    const done = assigned(value);
    const deferred = new Set(value.deferred || []);
    const first = records.find(record => !done.has(record.id) && !deferred.has(record.id))
      || records.find(record => !done.has(record.id));
    if (first) value.active = { representative: first.id, members: [first.id], page: 0 };
  };
  const save = async value => {
    const mappings = {};
    for (const group of [...value.groups, ...(value.drafts || []), ...(value.active ? [value.active] : [])]) group.id ||= randomUUID();
    for (const group of [...value.groups, ...(value.drafts || []), ...(value.active ? [value.active] : [])]) {
      const representative = byId.get(group.representative);
      for (const id of group.members) mappings[id] = {
        reel_url: byId.get(id)?.url || `https://www.instagram.com/reel/${id}/`,
        representative: group.representative, representative_reel_url: representative?.url || `https://www.instagram.com/reel/${group.representative}/`,
        cover_file: representative?.relativeFile || null,
        group_name: group.name || '', status: value.groups.includes(group) ? 'done' : 'in_progress'
      };
    }
    for (const item of value.miscellaneous || []) {
      const original = byId.get(item.id);
      mappings[item.id] = { reel_url: original?.url || `https://www.instagram.com/reel/${item.id}/`,
        representative: item.id, representative_reel_url: original?.url || `https://www.instagram.com/reel/${item.id}/`,
        cover_file: original?.relativeFile || null, group_name: '', status: 'reviewed_miscellaneous' };
    }
    const output = { ...value, updated_at: new Date().toISOString(), mappings };
    await mkdir(dirname(file), { recursive: true });
    const temporary = `${file}.${randomUUID()}.tmp`;
    await writeFile(temporary, JSON.stringify(output, null, 2) + '\n');
    await rename(temporary, file);
    return output;
  };
  const hadActive = Boolean(state.active);
  choose(state);
  if (!existing || !hadActive && state.active) state = await save(state);
  const view = () => {
    const done = completed(state);
    const unavailable = assigned(state);
    const members = new Set([...(state.active?.members || []), ...(state.active?.reviewMembers || [])]);
    let candidates = records.filter(record => !unavailable.has(record.id) && record.id !== state.active?.representative
      && (!state.active?.membersOnly || members.has(record.id)));
    if (state.reviewingMisc) {
      const reviewed = new Set((state.miscellaneous || []).map(row => row.id));
      candidates = records.filter(record => reviewed.has(record.id));
    }
    const rankingReference = state.active?.representative || (state.browsing ? state.browseContext?.reference : null);
    const referenceOwner = byId.get(rankingReference)?.username;
    if (rankingReference && displayOrder === 'similarity' && similarity) candidates = similarity.rank(rankingReference, candidates);
    if (rankingReference && displayOrder === 'creator') candidates = [
      ...candidates.filter(record => record.username === referenceOwner),
      ...candidates.filter(record => record.username !== referenceOwner)
    ];
    // Return the cleared reference to the end, rather than inserting it ahead
    // of the catalogue and shifting every existing page by one image.
    if (!state.active && state.browsing && !state.reviewingMisc && rankingReference) candidates = [
      ...candidates.filter(record => record.id !== rankingReference),
      ...candidates.filter(record => record.id === rankingReference)
    ];
    if (!state.active && state.browsing && !state.reviewingMisc && state.browseContext?.slots && candidates.length) {
      const offset = Math.min(state.browseContext.page || 0, Math.floor((candidates.length - 1) / 100)) * 100;
      const length = Math.min(100, candidates.length - offset);
      const available = new Map(candidates.map(record => [record.id, record]));
      const slots = state.browseContext.slots.slice(0, length).map(id => available.get(id) || null);
      const pinned = new Set(slots.filter(Boolean).map(record => record.id));
      const rest = candidates.filter(record => !pinned.has(record.id));
      let cursor = offset;
      const pageRows = Array.from({ length }, (_, index) => slots[index] || rest[cursor++]);
      candidates = [...rest.slice(0, offset), ...pageRows, ...rest.slice(cursor)];
    }
    const pages = Math.max(1, Math.ceil(candidates.length / 100));
    const page = Math.min(pageOverride ?? state.active?.page ?? state.browsePage ?? 0, pages - 1);
    const expose = record => record && ({ id: record.id, username: record.username, url: record.url, image: `/image/${record.id}` });
    return { revision: state.revision, total: records.length, completed: done.size, groupsDone: state.groups.length,
      remaining: records.length - done.size, miscellaneousCount: state.miscellaneous?.length || 0, reviewingMisc: Boolean(state.reviewingMisc), draftsCount: state.drafts?.length || 0, selected: state.active ? state.active.members.filter(id => id !== state.active.representative) : [],
      reference: expose(byId.get(state.active?.representative)) || null, browsing: Boolean(state.browsing), groupName: state.active?.name || '', membersOnly: Boolean(state.active?.membersOnly), order: rankingReference ? displayOrder : 'catalog', page, pages, candidates: candidates.slice(page * 100, (page + 1) * 100).map(expose),
      nameWarnings: [...state.groups, ...(state.drafts || [])].filter(group => similarName(group.name, state.active?.name)).map(group => group.name),
      superalbums: state.superalbums || [],
      albums: [...state.groups, ...(state.drafts || []), ...(state.active ? [state.active] : [])].map(group => ({
        id: group.id || group.representative, representative: group.representative, name: group.name || '',
        count: group.members.length, image: byId.has(group.representative) ? `/image/${group.representative}` : null,
        superalbumId: group.superalbum_id || '', status: group === state.active ? 'active' : state.groups.includes(group) ? 'done' : 'draft'
      })),
      history: [...state.groups.map(group => ({ representative: group.representative, name: group.name || '', count: group.members.length, draft: false })),
        ...(state.drafts || []).map(group => ({ representative: group.representative, name: group.name || '', count: group.members.length, draft: true })),
        ...(state.miscellaneous?.length ? [{ representative: '__miscellaneous__', name: 'Reviewed - miscellaneous', count: state.miscellaneous.length, miscellaneous: true }] : [])] };
  };
  return {
    view,
    mutate(command) {
      const operation = queue.then(async () => {
        const disk = await json(file, null);
        if (!disk || disk.revision !== state.revision) throw Object.assign(new Error('The saved session was changed by another process. Restart this helper before saving again.'), { status: 409 });
        if (command.revision !== state.revision) throw Object.assign(new Error('This session changed in another tab. Reloading the latest saved state.'), { status: 409 });
        if (command.action === 'order') {
          if (!['creator', 'catalog', ...(similarity ? ['similarity'] : [])].includes(command.order)) throw new Error('Invalid sort order.');
          displayOrder = command.order; pageOverride = 0;
          return view();
        }
        const next = structuredClone(state);
        if (next.active && pageOverride !== null) next.active.page = pageOverride;
        delete next.mappings;
        const albums = [...next.groups, ...(next.drafts || []), ...(next.active ? [next.active] : [])];
        for (const group of albums) group.id ||= group.representative;
        next.superalbums ||= [];
        if (command.name !== undefined && next.active) {
          if (typeof command.name !== 'string' || command.name.length > 160) throw new Error('Group names must be at most 160 characters.');
          next.active.name = command.name.trim();
        }
        if (['create-superalbum', 'rename-superalbum'].includes(command.action)) {
          if (typeof command.title !== 'string' || !groupNameKey(command.title) || command.title.length > 160) throw new Error('Superalbum names must contain 1–160 characters.');
          if (next.superalbums.some(album => album.id !== command.id && groupNameKey(album.name) === groupNameKey(command.title))) throw new Error('A superalbum with this name already exists.');
          if (command.action === 'create-superalbum') next.superalbums.push({ id: randomUUID(), name: command.title.trim() });
          else {
            const album = next.superalbums.find(album => album.id === command.id);
            if (!album) throw new Error('Superalbum not found.');
            album.name = command.title.trim();
          }
        } else if (command.action === 'delete-superalbum') {
          if (!next.superalbums.some(album => album.id === command.id)) throw new Error('Superalbum not found.');
          next.superalbums = next.superalbums.filter(album => album.id !== command.id);
          for (const group of albums) if (group.superalbum_id === command.id) delete group.superalbum_id;
        } else if (command.action === 'assign-superalbums') {
          if (!Array.isArray(command.ids) || !command.ids.length || command.ids.some(id => typeof id !== 'string')) throw new Error('Select at least one album.');
          const selectedIds = new Set(command.ids);
          const selectedAlbums = albums.filter(album => selectedIds.has(album.id));
          if (selectedAlbums.length !== selectedIds.size) throw new Error('An album was not found. Reload and select again.');
          let parentId = command.superalbumId;
          if (command.newTitle !== undefined) {
            if (typeof command.newTitle !== 'string' || !groupNameKey(command.newTitle) || command.newTitle.length > 160) throw new Error('Superalbum names must contain 1–160 characters.');
            if (next.superalbums.some(parent => groupNameKey(parent.name) === groupNameKey(command.newTitle))) throw new Error('A superalbum with this name already exists.');
            parentId = randomUUID();
            next.superalbums.push({ id: parentId, name: command.newTitle.trim() });
          } else if (parentId !== '' && !next.superalbums.some(parent => parent.id === parentId)) throw new Error('Choose a destination superalbum.');
          for (const album of selectedAlbums) {
            if (parentId) album.superalbum_id = parentId;
            else delete album.superalbum_id;
          }
        } else if (command.action === 'assign-superalbum') {
          const album = albums.find(group => group.id === command.id);
          if (!album) throw new Error('Album not found.');
          if (command.superalbumId !== '' && !next.superalbums.some(parent => parent.id === command.superalbumId)) throw new Error('Superalbum not found.');
          if (command.superalbumId) album.superalbum_id = command.superalbumId;
          else delete album.superalbum_id;
        } else if (command.action === 'browse') {
          const currentView = view();
          next.browseContext = { reference: next.active?.representative || next.browseContext?.reference, order: currentView.order };
          park(next); next.browsing = true; next.reviewingMisc = false; next.browsePage = currentView.page;
        } else if (command.action === 'review-misc') {
          if (!next.active) throw new Error('Choose a reference and select covers to mark as miscellaneous.');
          const currentView = view();
          const reviewedAt = new Date().toISOString();
          const previous = new Map((next.miscellaneous || []).map(item => [item.id, item]));
          for (const id of next.active.members) previous.set(id, { id, reviewed_at: reviewedAt });
          next.miscellaneous = [...previous.values()];
          next.browseContext = { reference: next.active.representative, order: currentView.order,
            page: currentView.page, slots: currentView.candidates.map(record => record.id) };
          next.browsePage = currentView.page;
          next.active = null; next.browsing = true; next.reviewingMisc = false;
        } else if (command.action === 'restore-misc' || command.action === 'pick-misc-reference') {
          if (!next.reviewingMisc || !(next.miscellaneous || []).some(item => item.id === command.id)) throw new Error('Choose a reviewed miscellaneous cover.');
          next.miscellaneous = next.miscellaneous.filter(item => item.id !== command.id);
          if (command.action === 'pick-misc-reference') {
            next.active = { representative: command.id, members: [command.id], page: 0 };
            next.browsing = false; next.reviewingMisc = false;
          }
        } else if (command.action === 'pick-reference') {
          if (next.active || !byId.has(command.id) || assigned(next).has(command.id)) throw new Error('Choose an unassigned cover while browsing without a reference.');
          next.active = { representative: command.id, members: [command.id], page: 0 };
          next.browsing = false; next.reviewingMisc = false;
        } else if (command.action === 'name-group') {
          const group = next.groups.find(group => group.representative === command.id);
          if (!group || typeof command.groupName !== 'string' || command.groupName.length > 160) throw new Error('Invalid group or name.');
          group.name = command.groupName.trim();
        } else if (command.action === 'rename') {
          if (!next.active) throw new Error('No active group to name.');
        } else if (command.action === 'select-page') {
          const visible = new Set(view().candidates.map(record => record.id));
          if (!next.active || !Array.isArray(command.ids) || command.ids.length > 100
            || command.ids.some(id => !visible.has(id))) throw new Error('Select only covers on the current page.');
          next.active.members = [...new Set([...next.active.members.filter(id => !visible.has(id)), ...command.ids])];
        } else if (command.action === 'toggle') {
          const id = command.id;
          if (!next.active || !byId.has(id) || assigned(next).has(id) || id === next.active.representative) throw new Error('This cover is not available for selection.');
          const index = next.active.members.indexOf(id);
          if (index < 0) next.active.members.push(id); else next.active.members.splice(index, 1);
        } else if (command.action === 'set-reference') {
          if (!next.active?.members.includes(command.id) || !byId.has(command.id)) throw new Error('Choose a selected member of this group as its reference.');
          next.active.representative = command.id;
          next.active.page = 0;
        } else if (command.action === 'scope') {
          if (!next.active || typeof command.membersOnly !== 'boolean') throw new Error('Invalid group view.');
          next.active.membersOnly = command.membersOnly;
          next.active.reviewMembers = [...new Set([...(next.active.reviewMembers || []), ...next.active.members])];
          next.active.page = 0;
        } else if (command.action === 'page') {
          if (!Number.isInteger(command.page) || command.page < 0 || command.page >= view().pages) throw new Error('Invalid page.');
          if (next.active) next.active.page = command.page; else next.browsePage = command.page;
        } else if (command.action === 'skip' || command.action === 'random') {
          if (!next.active) throw new Error('No active cover.');
          if (next.active.members.length > 1 || next.active.name) throw new Error('Finish this group or clear its name and selected matches before changing the reference.');
          const done = assigned(next);
          const candidates = records.filter(record => !done.has(record.id) && record.id !== next.active.representative);
          if (!candidates.length) throw new Error('There are no other unfinished covers.');
          next.deferred = [...new Set([...(next.deferred || []), next.active.representative])];
          const available = candidates.filter(record => !next.deferred.includes(record.id));
          const selected = command.action === 'random' ? candidates[randomInt(candidates.length)] : (available[0] || candidates[0]);
          next.active = { representative: selected.id, members: [selected.id], page: 0 };
        } else if (command.action === 'done') {
          if (!next.active) throw new Error('No active cover.');
          const currentView = view();
          next.browseContext = { reference: next.active.representative, order: currentView.order,
            page: currentView.page, slots: currentView.candidates.map(record => record.id) };
          next.browsePage = currentView.page;
          delete next.active.reviewMembers;
          delete next.active.membersOnly;
          next.groups.push({ ...next.active, completed_at: new Date().toISOString() });
          next.active = null;
          next.browsing = true;
        } else if (command.action === 'reopen') {
          if (command.id === '__miscellaneous__') {
            if (!next.miscellaneous?.length) throw new Error('No miscellaneous covers to review.');
            park(next); next.browsing = true; next.reviewingMisc = true; next.browsePage = 0;
          } else {
          const index = next.groups.findIndex(group => group.representative === command.id);
          const draftIndex = (next.drafts || []).findIndex(group => group.representative === command.id);
          if (index < 0 && draftIndex < 0) throw new Error('Group not found.');
          const reopened = index >= 0 ? next.groups.splice(index, 1)[0] : next.drafts.splice(draftIndex, 1)[0];
          park(next);
          next.active = reopened; next.browsing = false; next.reviewingMisc = false;
          next.active.page = 0;
          next.active.membersOnly = true;
          next.active.reviewMembers = [...next.active.members];
          }
        } else throw new Error('Unknown action.');
        const named = new Map();
        for (const group of [...next.groups, ...(next.drafts || []), ...(next.active ? [next.active] : [])]) {
          const key = groupNameKey(group.name);
          if (!key) continue;
          if (named.has(key)) throw Object.assign(new Error(`A group named "${named.get(key)}" already exists. Choose a different name.`), { status: 422 });
          named.set(key, group.name);
        }
        next.revision++;
        state = await save(next);
        pageOverride = null;
        return view();
      });
      queue = operation.catch(() => {});
      return operation;
    }
  };
}
