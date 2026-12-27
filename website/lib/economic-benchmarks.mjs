import { knownCountry } from './saved-observations.mjs';
import { summarizeProfileTable } from './profile-totals.mjs';

// Historical comparison rates from the finance brief, not current payout offers.
export const economicRates = Object.freeze({
  cpm: Object.freeze([2.10, 4.29]),
  rpm: Object.freeze([0.017, 0.16]),
  adFrequency: 0.10,
  accountPrice: 298,
  followersPerThousand: 4.30,
  likesPerThousand: 1.30
});

export const payoutEquivalent = views => Number.isFinite(views) && views >= 0
  ? economicRates.rpm.map(rate => views / 1000 * rate) : null;
const add = (a, b) => a.map((value, index) => value + b[index]);
const divide = (range, count) => range && count ? range.map(value => value / count) : null;

/** Uses the same retained, deduplicated reel observations as the overview table.
 * Missing views stay unknown; a recorded zero is a measured value. Never round
 * reel amounts before adding them. Countries describe accounts, not viewers.
 */
export function summarizeEconomicBenchmarks(rows, totals = summarizeProfileTable(rows)) {
  const profiles = rows.map(({ username, profile, observations }) => {
    const reels = observations.filter(item => Number.isFinite(item.views?.value) && item.views.value >= 0);
    return { username, country: profile.account_based_in, reels: reels.length,
      payout: reels.length ? reels.reduce((sum, reel) => add(sum, payoutEquivalent(reel.views.value)), [0, 0]) : null };
  });
  const measured = profiles.filter(profile => profile.payout !== null);
  const payout = measured.length ? measured.reduce((sum, profile) => add(sum, profile.payout), [0, 0]) : null;
  const topProfiles = [...measured].sort((a, b) => b.payout[1] - a.payout[1]
    || a.username.localeCompare(b.username)).slice(0, 10);
  const topTotal = topProfiles.reduce((sum, profile) => add(sum, profile.payout), [0, 0]);
  const countries = new Map();
  for (const profile of measured) {
    if (!knownCountry(profile.country)) continue;
    const row = countries.get(profile.country) || { payout: [0, 0], profiles: 0 };
    row.payout = add(row.payout, profile.payout);
    row.profiles++;
    countries.set(profile.country, row);
  }
  for (const row of countries.values()) row.average = divide(row.payout, row.profiles);
  const views = totals.views.covered ? totals.views.value : null;
  return { profiles, countries, payout, averagePayout: divide(payout, measured.length),
    topAveragePayout: divide(topTotal, topProfiles.length), topProfiles,
    profileCoverage: measured.length, reelCoverage: totals.views.covered,
    emv: views === null ? null : economicRates.cpm.map(rate => views / 1000 * rate),
    metaRevenue: views === null ? null : economicRates.cpm.map(rate => views / 1000 * rate * economicRates.adFrequency),
    resale: totals.profiles * economicRates.accountPrice,
    followerCost: totals.followers.covered ? totals.followers.value / 1000 * economicRates.followersPerThousand : null,
    likeCost: totals.likes.covered ? totals.likes.value / 1000 * economicRates.likesPerThousand : null };
}
