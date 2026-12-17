const unavailableErrors = new Set([
  'Instagram reports this page is unavailable.',
  'Instagram did not show the profile header.'
]);

export async function collectProfileStages({ runStage, readRun, update }) {
  for (const stage of ['profile', 'covers']) {
    await update({ status: 'running', stage, error: null });
    const result = runStage(stage);
    if (result.status === 0) continue;
    const run = stage === 'profile' ? await readRun() : {};
    const error = result.error?.message || run.error || `${stage === 'covers' ? 'Cover collection' : 'Collector'} failed.`;
    if (stage === 'profile' && unavailableErrors.has(run.error)) {
      await update({ status: 'blocked', stage, error });
      return;
    }
    await update({ status: 'partial', stage, error });
    throw new Error(error);
  }
  await update({ status: 'complete', stage: 'done', error: null });
}
