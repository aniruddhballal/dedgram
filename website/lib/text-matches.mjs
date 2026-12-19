export function rankTextMatches(texts, { limit = 10, threshold = 0.8, cache = {} } = {}) {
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

  const previousTexts = cache.threshold === threshold ? (cache.texts || []) : [];
  const known = new Set(previousTexts);
  const byText = new Map(entries.map(entry => [entry.text, entry]));
  const matches = [];
  const connect = (first, second) => {
    first.neighbors.push(second);
    second.neighbors.push(first);
    matches.push([first.text, second.text]);
  };
  for (const [firstIndex, secondIndex] of cache.threshold === threshold ? (cache.matches || []) : []) {
    const first = byText.get(previousTexts[firstIndex]);
    const second = byText.get(previousTexts[secondIndex]);
    if (first && second) connect(first, second);
  }
  const added = entries.filter(entry => !known.has(entry.text));
  const addedOrder = new Map(added.map((entry, index) => [entry, index]));
  for (const first of added) {
    if (!first.size) continue;
    for (const second of entries) {
      if (!second.size || first === second || (addedOrder.has(second) && addedOrder.get(second) <= addedOrder.get(first))) continue;
      const required = threshold * (first.size + second.size) / 2;
      if (required > first.size) break;
      if (required > second.size) continue;
      let shared = 0;
      for (const [pair, count] of first.pairs) {
        shared += Math.min(count, second.pairs.get(pair) ?? 0);
        if (shared >= required) { connect(first, second); break; }
      }
    }
  }
  cache.threshold = threshold;
  cache.texts = entries.map(entry => entry.text);
  const positions = new Map(cache.texts.map((text, index) => [text, index]));
  cache.matches = matches.map(([first, second]) => [positions.get(first), positions.get(second)]);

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
