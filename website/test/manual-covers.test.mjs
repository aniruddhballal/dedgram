import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { manualCoverStore } from '../lib/manual-covers.mjs';

test('miscellaneous review preserves individual covers, resumes and supports restoring or regrouping', async () => {
  const root = await mkdtemp(join(tmpdir(), 'manual-cover-misc-'));
  try {
    const records = ['a', 'b', 'c', 'd'].map(id => ({ id, username: 'one', url: `https://www.instagram.com/reel/${id}/`, relativeFile: `original/${id}.jpg` }));
    const file = join(root, 'groups.json');
    let store = await manualCoverStore(records, file), state = store.view();
    const action = async command => state = await store.mutate({ revision: state.revision, ...command });
    await action({ action: 'toggle', id: 'b' });
    await action({ action: 'review-misc' });
    assert.equal(state.reference, null);
    assert.equal(state.miscellaneousCount, 2);
    assert.equal(state.groupsDone, 0);
    assert.equal(state.completed, 2);
    assert.ok(state.candidates.every(row => !['a', 'b'].includes(row.id)));
    const saved = JSON.parse(await readFile(file));
    for (const id of ['a', 'b']) {
      assert.equal(saved.mappings[id].representative, id);
      assert.equal(saved.mappings[id].cover_file, `original/${id}.jpg`);
      assert.equal(saved.mappings[id].status, 'reviewed_miscellaneous');
    }
    store = await manualCoverStore(records, file); state = store.view();
    await action({ action: 'reopen', id: '__miscellaneous__' });
    assert.equal(state.reviewingMisc, true);
    assert.deepEqual(state.candidates.map(row => row.id), ['a', 'b']);
    await action({ action: 'restore-misc', id: 'b' });
    assert.equal(state.miscellaneousCount, 1);
    assert.equal(JSON.parse(await readFile(file)).mappings.b, undefined);
    await assert.rejects(action({ action: 'restore-misc', id: 'd' }), /reviewed miscellaneous/);
    await action({ action: 'browse' });
    assert.ok(state.candidates.some(row => row.id === 'b'));
    await action({ action: 'reopen', id: '__miscellaneous__' });
    await action({ action: 'pick-misc-reference', id: 'a' });
    assert.equal(state.reference.id, 'a');
    assert.equal(state.miscellaneousCount, 0);
    await action({ action: 'toggle', id: 'b' });
    await action({ action: 'done' });
    assert.equal(state.groupsDone, 1);
    assert.equal(JSON.parse(await readFile(file)).mappings.b.representative, 'a');
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('finishing a group clears the reference and replaces only assigned slots without losing catalogue entries', async () => {
  const root = await mkdtemp(join(tmpdir(), 'manual-cover-done-layout-'));
  try {
    const records = Array.from({ length: 505 }, (_, i) => ({ id: `reel${i}`, username: 'one', relativeFile: `${i}.jpg` }));
    const similarity = { rank: (_, rows) => [...rows].reverse() };
    const file = join(root, 'groups.json');
    let store = await manualCoverStore(records, file, { similarity }), state = store.view();
    const action = async command => state = await store.mutate({ revision: state.revision, ...command });
    const earlierPageId = state.candidates[0].id;
    await action({ action: 'toggle', id: earlierPageId });
    await action({ action: 'page', page: 2 });
    const before = state.candidates.map(row => row.id);
    const selectedSlots = [0, 20, 99];
    for (const index of selectedSlots) await action({ action: 'toggle', id: before[index] });
    const assigned = new Set(['reel0', earlierPageId, ...selectedSlots.map(index => before[index])]);
    await action({ action: 'done' });
    assert.equal(state.reference, null);
    assert.equal(state.page, 2);
    assert.equal(state.order, 'similarity');
    assert.equal(state.completed, assigned.size);
    const after = state.candidates.map(row => row.id);
    for (let index = 0; index < 100; index++) {
      if (!selectedSlots.includes(index)) assert.equal(after[index], before[index]);
      assert.ok(!assigned.has(after[index]));
    }
    store = await manualCoverStore(records, file, { similarity }); state = store.view();
    assert.equal(state.reference, null);
    assert.deepEqual(state.candidates.map(row => row.id), after);
    const all = [];
    for (let page = 0; page < state.pages; page++) {
      await action({ action: 'page', page });
      all.push(...state.candidates.map(row => row.id));
    }
    assert.equal(all.length, records.length - assigned.size);
    assert.equal(new Set(all).size, all.length);
    for (const record of records) assert.equal(all.includes(record.id), !assigned.has(record.id));
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('clearing the reference preserves similarity, profile and catalog ordering, including after restart', async () => {
  const root = await mkdtemp(join(tmpdir(), 'manual-cover-browse-order-'));
  try {
    const records = Array.from({ length: 305 }, (_, i) => ({ id: `reel${i}`, username: i % 2 ? 'other' : 'one', relativeFile: `${i}.jpg` }));
    const similarity = { rank: (reference, rows) => {
      assert.equal(reference, 'reel0');
      return [...rows].sort((a, b) => Number(b.id.slice(4)) - Number(a.id.slice(4)));
    } };
    for (const order of ['similarity', 'creator', 'catalog']) {
      const file = join(root, `${order}.json`);
      let store = await manualCoverStore(records, file, { similarity });
      let state = store.view();
      state = await store.mutate({ revision: state.revision, action: 'order', order });
      state = await store.mutate({ revision: state.revision, action: 'page', page: 2 });
      const before = state.candidates.map(row => row.id);
      state = await store.mutate({ revision: state.revision, action: 'browse' });
      assert.equal(state.reference, null);
      assert.equal(state.page, 2);
      assert.equal(state.order, order);
      assert.deepEqual(state.candidates.map(row => row.id), before);
      store = await manualCoverStore(records, file, { similarity });
      assert.equal(store.view().order, order);
      assert.deepEqual(store.view().candidates.map(row => row.id), before);
      assert.equal(JSON.parse(await readFile(file)).mappings.reel0, undefined);
    }
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('browsing without a reference preserves the current page and resumes it after restart', async () => {
  const root = await mkdtemp(join(tmpdir(), 'manual-cover-page-'));
  try {
    const records = Array.from({ length: 305 }, (_, i) => ({ id: `reel${i}`, username: 'one', relativeFile: `${i}.jpg` }));
    const file = join(root, 'groups.json');
    const store = await manualCoverStore(records, file);
    let state = store.view();
    state = await store.mutate({ revision: state.revision, action: 'page', page: 2 });
    state = await store.mutate({ revision: state.revision, action: 'browse' });
    assert.equal(state.reference, null);
    assert.equal(state.page, 2);
    assert.equal(JSON.parse(await readFile(file)).browsePage, 2);
    assert.equal((await manualCoverStore(records, file)).view().page, 2);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('reference-free browsing resumes, excludes assigned covers and preserves parked drafts', async () => {
  const root = await mkdtemp(join(tmpdir(), 'manual-cover-browse-'));
  try {
    const records = ['a', 'b', 'c', 'd', 'e'].map(id => ({ id, username: 'one',
      url: `https://www.instagram.com/reel/${id}/`, relativeFile: `${id}.jpg` }));
    const file = join(root, 'groups.json');
    let store = await manualCoverStore(records, file), state = store.view();
    const action = async command => state = await store.mutate({ revision: state.revision, ...command });
    await action({ action: 'rename', name: 'Saved draft' });
    await action({ action: 'toggle', id: 'b' });
    await action({ action: 'browse' });
    assert.equal(state.reference, null);
    assert.deepEqual(state.candidates.map(row => row.id), ['c', 'd', 'e']);
    assert.equal(state.draftsCount, 1);
    assert.equal(state.history[0].draft, true);
    assert.equal(JSON.parse(await readFile(file)).mappings.b.status, 'in_progress');
    const before = await readFile(file, 'utf8');
    store = await manualCoverStore(records, file); state = store.view();
    assert.equal(state.reference, null);
    assert.equal(await readFile(file, 'utf8'), before);
    await action({ action: 'page', page: 0 });
    await assert.rejects(action({ action: 'pick-reference', id: 'a' }), /unassigned cover/);
    await action({ action: 'pick-reference', id: 'c' });
    assert.equal(state.reference.id, 'c');
    await action({ action: 'toggle', id: 'd' });
    await action({ action: 'browse' });
    assert.deepEqual(state.candidates.map(row => row.id), ['e']);
    await action({ action: 'reopen', id: 'a' });
    assert.equal(state.groupName, 'Saved draft');
    assert.deepEqual(state.selected, ['b']);
    await action({ action: 'done' });
    assert.equal(state.reference, null);
    assert.equal(state.completed, 2);
    await action({ action: 'browse' });
    assert.deepEqual(state.candidates.map(row => row.id), ['e']);
    assert.equal(JSON.parse(await readFile(file)).mappings.e, undefined);
    await action({ action: 'reopen', id: 'c' });
    assert.deepEqual(state.selected, ['d']);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('group titles reject normalized duplicates and warn about similar names without blocking them', async () => {
  const root = await mkdtemp(join(tmpdir(), 'manual-cover-names-'));
  try {
    const records = ['a', 'b', 'c'].map(id => ({ id, url: `https://www.instagram.com/reel/${id}/`, relativeFile: `${id}.jpg` }));
    const file = join(root, 'groups.json');
    const store = await manualCoverStore(records, file);
    let state = store.view();
    const action = async command => state = await store.mutate({ revision: state.revision, ...command });
    await action({ action: 'rename', name: 'Lamine Yamal' });
    await action({ action: 'rename', name: 'Lamine Yamal' });
    await action({ action: 'done' });
    await action({ action: 'pick-reference', id: 'b' });
    const before = await readFile(file, 'utf8');
    await assert.rejects(action({ action: 'rename', name: '  LAMINE   yamal  ' }), /already exists/);
    assert.equal(await readFile(file, 'utf8'), before);
    await action({ action: 'rename', name: 'Lamine Yamall' });
    assert.deepEqual(state.nameWarnings, ['Lamine Yamal']);
    await assert.rejects(action({ action: 'name-group', id: 'a', groupName: 'lamine yamall' }), /already exists/);
    await action({ action: 'rename', name: '' });
    assert.deepEqual(state.nameWarnings, []);
    await action({ action: 'done' });
    await action({ action: 'pick-reference', id: 'c' });
    await action({ action: 'rename', name: '' });
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('same-profile sorting and replacing a group reference preserve all members and its name', async () => {
  const root = await mkdtemp(join(tmpdir(), 'manual-cover-reference-'));
  try {
    const records = [['a', 'one'], ['b', 'two'], ['c', 'one'], ['d', 'three']].map(([id, username]) => ({ id, username,
      url: `https://www.instagram.com/reel/${id}/`, relativeFile: `${id}.jpg` }));
    const file = join(root, 'groups.json');
    const store = await manualCoverStore(records, file);
    let state = store.view();
    const action = async command => state = await store.mutate({ revision: state.revision, ...command });
    assert.deepEqual(state.candidates.map(row => row.id), ['c', 'b', 'd']);
    await action({ action: 'order', order: 'catalog' });
    assert.deepEqual(state.candidates.map(row => row.id), ['b', 'c', 'd']);
    await action({ action: 'toggle', id: 'b' });
    await action({ action: 'toggle', id: 'c' });
    await action({ action: 'rename', name: 'Example group' });
    await action({ action: 'done' });
    await action({ action: 'reopen', id: 'a' });
    assert.equal(state.membersOnly, true);
    assert.deepEqual(state.candidates.map(row => row.id), ['b', 'c']);
    await action({ action: 'set-reference', id: 'b' });
    assert.equal(state.reference.id, 'b');
    assert.equal(state.groupName, 'Example group');
    assert.deepEqual(new Set(state.selected), new Set(['a', 'c']));
    const saved = JSON.parse(await readFile(file));
    for (const id of ['a', 'b', 'c']) assert.equal(saved.mappings[id].representative, 'b');
    await assert.rejects(action({ action: 'set-reference', id: 'd' }), /selected member/);
    await action({ action: 'toggle', id: 'c' });
    assert.ok(state.candidates.some(row => row.id === 'c'), 'Deselected members stay visible for undo while reviewing');
    await action({ action: 'done' });
    assert.equal(state.history[0].representative, 'b');
    assert.equal(state.history[0].count, 2);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('skip and random change only unfinished references and never discard a group in progress', async () => {
  const root = await mkdtemp(join(tmpdir(), 'manual-cover-skip-'));
  try {
    const records = ['a', 'b', 'c', 'd'].map(id => ({ id, url: `https://www.instagram.com/reel/${id}/`, relativeFile: `${id}.jpg` }));
    const file = join(root, 'groups.json');
    let store = await manualCoverStore(records, file);
    let state = store.view();
    const action = async command => state = await store.mutate({ revision: state.revision, ...command });
    await action({ action: 'skip' });
    assert.equal(state.reference.id, 'b');
    assert.ok(state.candidates.some(row => row.id === 'a'));
    assert.equal(state.completed, 0);
    await action({ action: 'done' });
    assert.equal(state.reference, null);
    await action({ action: 'pick-reference', id: 'c' });
    await action({ action: 'random' });
    assert.ok(['a', 'd'].includes(state.reference.id));
    assert.equal(state.completed, 1);
    const chosen = state.reference.id;
    store = await manualCoverStore(records, file); state = store.view();
    assert.equal(state.reference.id, chosen);
    await action({ action: 'rename', name: 'Keep this draft' });
    await assert.rejects(action({ action: 'skip' }), /Finish this group/);
    assert.equal(store.view().groupName, 'Keep this draft');
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('manual matching saves immediately, resumes pages and selections, excludes done groups and supports undo', async () => {
  const root = await mkdtemp(join(tmpdir(), 'manual-covers-'));
  try {
    const records = Array.from({ length: 205 }, (_, i) => ({ id: `reel${i}`, username: 'example',
      url: `https://www.instagram.com/reel/reel${i}/`, relativeFile: `covers/reel${i}.jpg` }));
    const file = join(root, 'groups.json');
    let store = await manualCoverStore(records, file);
    let state = store.view();
    assert.equal(state.reference.id, 'reel0');
    assert.equal(state.candidates.length, 100);
    const action = async command => state = await store.mutate({ revision: state.revision, ...command });
    await action({ action: 'rename', name: '  Sunglasses cover  ' });
    assert.equal(JSON.parse(await readFile(file)).active.name, 'Sunglasses cover');
    await action({ action: 'toggle', id: 'reel1' });
    assert.equal(JSON.parse(await readFile(file)).mappings.reel1.representative, 'reel0');
    await action({ action: 'toggle', id: 'reel1' });
    assert.equal(JSON.parse(await readFile(file)).mappings.reel1, undefined);
    const pageIds = state.candidates.map(row => row.id);
    await action({ action: 'select-page', ids: pageIds });
    assert.equal(state.selected.length, 100);
    await action({ action: 'page', page: 1 });
    const otherId = state.candidates[0].id;
    await action({ action: 'select-page', ids: [otherId] });
    assert.equal(state.selected.length, 101);
    await action({ action: 'select-page', ids: [] });
    assert.equal(state.selected.length, 100, 'Clearing a page preserves selections on other pages');
    await assert.rejects(action({ action: 'select-page', ids: [pageIds[0]] }), /current page/);
    await action({ action: 'page', page: 0 });
    await action({ action: 'select-page', ids: [] });
    await action({ action: 'toggle', id: 'reel1' });
    await action({ action: 'page', page: 1 });
    store = await manualCoverStore(records, file); state = store.view();
    assert.equal(state.page, 1);
    assert.equal(state.groupName, 'Sunglasses cover');
    assert.deepEqual(state.selected, ['reel1']);
    await action({ action: 'done' });
    assert.equal(state.reference, null);
    assert.equal(state.completed, 2);
    assert.equal(state.history[0].name, 'Sunglasses cover');
    await action({ action: 'name-group', id: 'reel0', groupName: 'Renamed saved group' });
    assert.equal(state.history[0].name, 'Renamed saved group');
    assert.equal(JSON.parse(await readFile(file)).mappings.reel1.group_name, 'Renamed saved group');
    assert.ok(state.candidates.every(row => !['reel0', 'reel1'].includes(row.id)));
    await assert.rejects(store.mutate({ revision: state.revision - 1, action: 'done' }), /another tab/);
    await action({ action: 'reopen', id: 'reel0' });
    assert.equal(state.groupName, 'Renamed saved group');
    assert.deepEqual(state.selected, ['reel1']);
    assert.equal(state.completed, 0);
    await action({ action: 'toggle', id: 'reel1' });
    assert.equal(JSON.parse(await readFile(file)).mappings.reel1, undefined);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('superalbums persist across reopening, reference changes and restarts; removal keeps albums', async () => {
  const root = await mkdtemp(join(tmpdir(), 'manual-superalbums-'));
  try {
    const records = ['a', 'b', 'c'].map(id => ({ id, username: 'one', relativeFile: `${id}.jpg` }));
    const file = join(root, 'groups.json');
    let store = await manualCoverStore(records, file), state = store.view();
    const action = async command => state = await store.mutate({ revision: state.revision, ...command });
    await action({ action: 'rename', name: 'Cats' });
    await action({ action: 'toggle', id: 'b' });
    await action({ action: 'done' });
    const albumId = state.albums[0].id;
    await action({ action: 'create-superalbum', title: 'Animals' });
    const parent = state.superalbums[0].id;
    await assert.rejects(action({ action: 'create-superalbum', title: '  ANIMALS  ' }), /already exists/);
    await assert.rejects(action({ action: 'create-superalbum', title: ' ' }), /1–160/);
    await assert.rejects(action({ action: 'assign-superalbum', id: albumId, superalbumId: 'missing' }), /not found/);
    await action({ action: 'assign-superalbum', id: albumId, superalbumId: parent });
    await action({ action: 'reopen', id: 'a' });
    await action({ action: 'set-reference', id: 'b' });
    assert.equal(state.albums[0].id, albumId);
    assert.equal(state.albums[0].superalbumId, parent);
    await action({ action: 'done' });
    store = await manualCoverStore(records, file); state = store.view();
    assert.equal(state.albums[0].superalbumId, parent);
    await action({ action: 'rename-superalbum', id: parent, title: 'Pets' });
    assert.equal(state.superalbums[0].name, 'Pets');
    await action({ action: 'assign-superalbum', id: albumId, superalbumId: '' });
    assert.equal(state.albums[0].superalbumId, '');
    await action({ action: 'assign-superalbum', id: albumId, superalbumId: parent });
    await action({ action: 'delete-superalbum', id: parent });
    assert.equal(state.albums.length, 1);
    assert.equal(state.albums[0].superalbumId, '');
    const saved = JSON.parse(await readFile(file));
    assert.equal(saved.groups[0].name, 'Cats');
    assert.equal(saved.groups[0].members.length, 2);
    assert.equal(saved.mappings.a.representative, 'b');
    assert.deepEqual(saved.superalbums, []);
    store = await manualCoverStore(records, file);
    assert.equal(store.view().albums[0].superalbumId, '');
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('bulk assignment creates a parent and moves selected albums atomically', async () => {
  const root = await mkdtemp(join(tmpdir(), 'manual-bulk-albums-'));
  try {
    const file = join(root, 'groups.json');
    const records = ['a', 'b', 'c'].map(id => ({ id, username: 'one', relativeFile: `${id}.jpg` }));
    let store = await manualCoverStore(records, file), state = store.view();
    const action = async command => state = await store.mutate({ revision: state.revision, ...command });
    await action({ action: 'rename', name: 'Ronaldo goal' });
    await action({ action: 'done' });
    await action({ action: 'pick-reference', id: 'b' });
    await action({ action: 'rename', name: 'Ronaldo interview' });
    await action({ action: 'done' });
    await action({ action: 'pick-reference', id: 'c' });
    const ids = state.albums.filter(album => album.name.includes('Ronaldo')).map(album => album.id);
    const before = await readFile(file, 'utf8');
    await assert.rejects(action({ action: 'assign-superalbums', ids: [...ids, 'missing'], newTitle: 'Football' }), /not found/);
    assert.equal(await readFile(file, 'utf8'), before);
    await action({ action: 'assign-superalbums', ids, newTitle: 'Football' });
    const parent = state.superalbums[0].id;
    assert.ok(state.albums.filter(album => ids.includes(album.id)).every(album => album.superalbumId === parent));
    assert.equal(state.albums.find(album => album.representative === 'c').superalbumId, '');
    store = await manualCoverStore(records, file); state = store.view();
    assert.ok(state.albums.filter(album => ids.includes(album.id)).every(album => album.superalbumId === parent));
    await assert.rejects(action({ action: 'assign-superalbums', ids, superalbumId: 'missing' }), /destination/);
    await assert.rejects(action({ action: 'assign-superalbums', ids: [], superalbumId: parent }), /at least one/);
    await assert.rejects(action({ action: 'assign-superalbums', ids, newTitle: 'FOOTBALL' }), /already exists/);
    await action({ action: 'assign-superalbums', ids, superalbumId: '' });
    assert.ok(state.albums.every(album => !album.superalbumId));
    await action({ action: 'assign-superalbums', ids, superalbumId: parent });
    assert.ok(state.albums.filter(album => ids.includes(album.id)).every(album => album.superalbumId === parent));
  } finally { await rm(root, { recursive: true, force: true }); }
});
