import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeSuperalbums } from '../lib/superalbum-totals.mjs';

test('superalbums sum assigned reels and divide by distinct profiles', () => {
  const rows = summarizeSuperalbums([
    { name: 'Animals', members: ['a', 'b', 'a', 'c'] },
    { name: 'Empty', members: [] }
  ], [
    { shortcode: 'a', username: 'one', likes: { value: 10 }, views: { value: 100 }, comments: { value: 0 } },
    { shortcode: 'b', username: 'one', likes: { value: 20 }, views: { value: 200 }, comments: { value: 4 } },
    { shortcode: 'unassigned', username: 'three', likes: { value: 999 } }
  ], [{ shortcode: 'c', username: 'two' }]);
  assert.deepEqual(rows[0], { name: 'Animals', reels: 3, likes: 30, views: 300, comments: 4,
    profiles: 2, average_likes: 15, average_comments: 2, average_views: 150 });
  assert.equal(rows[1].profiles, 0);
  assert.equal(rows[1].average_views, null);
});
