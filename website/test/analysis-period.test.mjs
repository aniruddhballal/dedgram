import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { analysisPeriod, syncAnalysisPeriod } from '../lib/analysis-period.mjs';
import { json, save } from '../lib/incremental.mjs';

test('analysis period counts inclusive calendar days using India dates', () => {
  assert.deepEqual(analysisPeriod('2026-12-21T01:31:35.131Z'), {
    started_on: '2026-10-17', ended_on: '2026-12-21', days: 66
  });
  assert.equal(analysisPeriod('2026-12-21T20:00:00Z').ended_on, '2026-12-22');
  assert.equal(analysisPeriod('2026-10-17T00:00:00Z').days, 1);
  assert.equal(analysisPeriod(null), null);
  assert.equal(analysisPeriod('invalid'), null);
});

test('sync updates the latest batch date and retains it without private batch state', async () => {
  const repo = await mkdtemp(join(tmpdir(), 'analysis-period-'));
  const site = join(repo, 'website');
  const job = join(repo, 'collector/.auth/profile-batch.json');
  const output = join(site, 'snapshot/analysis-period.json');
  try {
    await save(job, { started_at: '2026-12-21T01:31:35.131Z', profiles: ['private'] });
    await syncAnalysisPeriod(site, repo);
    assert.deepEqual(await json(output), { started_on: '2026-10-17', latest_batch_at: '2026-12-21T01:31:35.131Z' });
    await save(job, { started_at: '2026-12-22T01:00:00Z' });
    await syncAnalysisPeriod(site, repo);
    await rm(job);
    await syncAnalysisPeriod(site, repo);
    assert.equal((await json(output)).latest_batch_at, '2026-12-22T01:00:00Z');
  } finally {
    await rm(repo, { recursive: true, force: true });
  }
});
