import test from 'node:test';
import assert from 'node:assert/strict';
import { detailCoverage } from '../src/batch2.mjs';

const reel = { kind: 'reel', url: 'https://www.instagram.com/reel/example/' };
const grid = { reel: { complete: true, items: [reel] } };

test('primary grid metrics alone do not complete deep analysis', () => {
  assert.equal(detailCoverage(grid, []).complete, false);
  assert.equal(detailCoverage(grid, [{ ...reel, status: 'pending', likes: { value: 1 }, comments: { value: 0 }, views: { value: 2 } }]).complete, false);
});

test('every discovered reel needs a handled record without unresolved errors', () => {
  assert.equal(detailCoverage(grid, [{ ...reel, status: 'complete' }]).complete, true);
  assert.equal(detailCoverage(grid, [{ ...reel, status: 'complete', last_error: 'Login required' }]).complete, false);
  assert.equal(detailCoverage(grid, [{ ...reel, status: 'partial' }]).complete, false);
  assert.equal(detailCoverage(grid, [{ ...reel, status: 'archived' }]).complete, true);
});

test('an unverified inventory cannot be deep-analysis complete', () => {
  assert.equal(detailCoverage({ reel: { ...grid.reel, complete: false } }, [{ ...reel, status: 'complete' }]).complete, false);
  assert.equal(detailCoverage({}, []).complete, false);
  assert.equal(detailCoverage({ reel: { complete: true, items: [] } }, []).complete, true);
});
