import test from 'node:test';
import assert from 'node:assert/strict';
import { payoutEquivalent, summarizeEconomicBenchmarks } from '../lib/economic-benchmarks.mjs';

const metric = value => ({ value });
const row = (username, country, views, profile = {}, likes = []) => {
  const observations = views.map((value, index) => ({ kind: 'reel', url: `${username}/${index}`,
    views: metric(value), likes: metric(likes[index]) }));
  return { username, profile: { account_based_in: country, ...profile }, observations,
    items: observations, discovery: { reel: { items: [] } } };
};
const near = (actual, expected) => assert(Math.abs(actual - expected) < 1e-9, `${actual} != ${expected}`);
const rangeNear = (actual, expected) => actual.forEach((value, index) => near(value, expected[index]));

test('reel equivalents roll into profiles, countries and global ranges without rounding', () => {
  const rows = [row('one', 'India', [1000, 250]), row('two', 'India', [2000]),
    row('three', 'United States', [500]), row('four', 'Not shared', [125])];
  const result = summarizeEconomicBenchmarks(rows);
  rangeNear(result.profiles[0].payout, [0.02125, 0.20]);
  rangeNear(result.countries.get('India').payout, [0.05525, 0.52]);
  rangeNear(result.countries.get('India').average, [0.027625, 0.26]);
  assert.equal(result.countries.size, 2);
  rangeNear(result.payout, payoutEquivalent(3875));
  rangeNear(result.averagePayout, payoutEquivalent(3875 / 4));
  rangeNear(result.emv, [3.875 * 2.10, 3.875 * 4.29]);
  rangeNear(result.metaRevenue, result.emv.map(value => value * 0.10));
  assert.equal(result.reelCoverage, 5);
  assert.equal(result.profileCoverage, 4);
});

test('missing view data is omitted from averages while observed zero remains measured', () => {
  const result = summarizeEconomicBenchmarks([row('zero', 'India', [0]),
    row('unknown', 'India', [null, NaN, -1, Infinity]), row('known', 'India', [1000])]);
  assert.equal(result.profileCoverage, 2);
  assert.equal(result.countries.get('India').profiles, 2);
  assert.equal(result.profiles[1].payout, null);
  rangeNear(result.averagePayout, payoutEquivalent(500));
  assert.equal(payoutEquivalent(null), null);
  assert.equal(payoutEquivalent(-1), null);
  assert.deepEqual(payoutEquivalent(0), [0, 0]);
});

test('top ten average uses the ten highest profile sums rather than ten reels', () => {
  const rows = Array.from({ length: 12 }, (_, index) => row(`user${index}`, 'India', [(index + 1) * 1000]));
  rows[0] = row('user0', 'India', [20_000, 30_000]);
  const result = summarizeEconomicBenchmarks(rows);
  assert.equal(result.topProfiles.length, 10);
  assert.equal(result.topProfiles[0].username, 'user0');
  assert(!result.topProfiles.some(profile => ['user1', 'user2'].includes(profile.username)));
  rangeNear(result.topAveragePayout, payoutEquivalent((50_000 + 72_000) / 10));
});

test('cost components preserve currency-specific rates and saved follower peaks', () => {
  const result = summarizeEconomicBenchmarks([
    row('one', 'India', [1000], { followers_count: metric(500), saved_metric_peaks: { followers_count: metric(2000) } }, [3000]),
    row('two', 'India', [], { followers_count: metric(0) })
  ]);
  near(result.followerCost, 8.6);
  near(result.likeCost, 3.9);
  assert.equal(result.resale, 2 * 298);
  rangeNear(result.topAveragePayout, payoutEquivalent(1000));
});

test('no observations stay unavailable; empty catalog and measured zeroes are distinct', () => {
  const empty = summarizeEconomicBenchmarks([]);
  for (const key of ['payout', 'averagePayout', 'topAveragePayout', 'emv', 'metaRevenue', 'followerCost', 'likeCost']) assert.equal(empty[key], null);
  assert.equal(empty.resale, 0);
  const zero = summarizeEconomicBenchmarks([row('zero', 'India', [0], { followers_count: metric(0) }, [0])]);
  assert.deepEqual(zero.payout, [0, 0]);
  assert.deepEqual(zero.emv, [0, 0]);
  assert.equal(zero.followerCost, 0);
  assert.equal(zero.likeCost, 0);
});
