import test from 'node:test';
import assert from 'node:assert/strict';
import { collectProfileStages } from '../src/batch.mjs';

function fixture(results, error = null) {
  const stages = [];
  const updates = [];
  return {
    stages, updates,
    options: {
      runStage(stage) { stages.push(stage); return results[stage]; },
      readRun: async () => ({ error }),
      update: async result => { updates.push(result); }
    }
  };
}

test('a batch profile is complete only after profile and cover collection succeed', async () => {
  const f = fixture({ profile: { status: 0 }, covers: { status: 0 } });
  await collectProfileStages(f.options);
  assert.deepEqual(f.stages, ['profile', 'covers']);
  assert.deepEqual(f.updates.map(({ status, stage }) => [status, stage]), [
    ['running', 'profile'], ['running', 'covers'], ['complete', 'done']
  ]);
});

test('unavailable profiles skip covers without stopping the batch', async () => {
  const f = fixture({ profile: { status: 1 } }, 'Instagram reports this page is unavailable.');
  await collectProfileStages(f.options);
  assert.deepEqual(f.stages, ['profile']);
  assert.equal(f.updates.at(-1).status, 'blocked');
});

test('profile rate limits stop collection before covers', async () => {
  const f = fixture({ profile: { status: 1 } }, 'HTTP 429');
  await assert.rejects(collectProfileStages(f.options), /HTTP 429/);
  assert.deepEqual(f.stages, ['profile']);
  assert.equal(f.updates.at(-1).status, 'partial');
});

test('failed covers leave the combined result incomplete', async () => {
  const f = fixture({ profile: { status: 0 }, covers: { status: 1 } });
  await assert.rejects(collectProfileStages(f.options), /Cover collection failed/);
  assert.equal(f.updates.at(-1).stage, 'covers');
  assert.equal(f.updates.at(-1).status, 'partial');
});

test('a cover collection exception records its error', async () => {
  const f = fixture({ profile: { status: 0 } });
  const runStage = f.options.runStage;
  f.options.runStage = async stage => {
    if (stage === 'covers') throw new Error('Cover browser failed');
    return runStage(stage);
  };
  await assert.rejects(collectProfileStages(f.options), /Cover browser failed/);
  assert.equal(f.updates.at(-1).status, 'partial');
});
