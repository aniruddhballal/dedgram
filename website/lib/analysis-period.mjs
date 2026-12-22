import { join } from 'node:path';
import { json, save } from './incremental.mjs';

// Date of the repository's initial commit, in the project's local timezone.
export const projectStartedOn = '2026-10-17';
const localDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit'
});

export function analysisPeriod(latestBatchAt) {
  if (!latestBatchAt || !Number.isFinite(Date.parse(latestBatchAt))) return null;
  const endedOn = localDate.format(new Date(latestBatchAt));
  const days = Math.round((Date.parse(endedOn) - Date.parse(projectStartedOn)) / 86400000) + 1;
  return days > 0 ? { started_on: projectStartedOn, ended_on: endedOn, days } : null;
}

export async function syncAnalysisPeriod(site, repo) {
  const file = join(site, 'snapshot', 'analysis-period.json');
  const previous = await json(file);
  const batch = await json(join(repo, 'collector', '.auth', 'profile-batch.json'));
  // Retain the published date when private local batch state is unavailable.
  const latestBatchAt = [previous.latest_batch_at, batch.started_at]
    .filter(value => value && Number.isFinite(Date.parse(value)))
    .sort((a, b) => Date.parse(b) - Date.parse(a))[0] || null;
  await save(file, { started_on: projectStartedOn, latest_batch_at: latestBatchAt });
}
