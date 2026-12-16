export function rankTextMatches(texts, { limit = 10, threshold = 0.8 } = {}) {
  const counts = new Map();
  for (const text of texts) {
    if (typeof text !== 'string' || !text.trim()) continue;
    counts.set(text, (counts.get(text) ?? 0) + 1);
  }

  const entries = Array.from(counts, ([text, exact]) => {
    const characters = Array.from(text.normalize('NFC').toLowerCase().trim().replace(/\s+/gu, ' '));
    const pairs = new Map();
    for (let index = 1; index < characters.length; index++) {
      const pair = characters[index - 1] + characters[index];
      pairs.set(pair, (pairs.get(pair) ?? 0) + 1);
    }
    return { text, exact, pairs, size: Math.max(0, characters.length - 1), neighbors: [] };
  }).sort((a, b) => a.size - b.size);

  for (let index = 0; index < entries.length; index++) {
    const first = entries[index];
    if (!first.size) continue;
    for (let next = index + 1; next < entries.length; next++) {
      const second = entries[next];
      const required = threshold * (first.size + second.size) / 2;
      if (required > first.size) break;

      let shared = 0;
      for (const [pair, count] of first.pairs) {
        shared += Math.min(count, second.pairs.get(pair) ?? 0);
        if (shared >= required) {
          first.neighbors.push(second);
          second.neighbors.push(first);
          break;
        }
      }
    }
  }

  const ranked = [];
  const remaining = new Set(entries);
  while (ranked.length < limit) {
    let best;
    let bestSimilar = 0;
    let bestTotal = 1;
    for (const entry of remaining) {
      const similar = entry.neighbors.reduce((sum, neighbor) => sum + (remaining.has(neighbor) ? neighbor.exact : 0), 0);
      const total = entry.exact + similar;
      if (total > bestTotal || (best && total === bestTotal && entry.exact > best.exact)) {
        best = entry;
        bestSimilar = similar;
        bestTotal = total;
      }
    }
    if (!best) break;

    ranked.push({ text: best.text, exact: best.exact, similar: bestSimilar });
    remaining.delete(best);
    for (const neighbor of best.neighbors) remaining.delete(neighbor);
  }
  return ranked;
}
