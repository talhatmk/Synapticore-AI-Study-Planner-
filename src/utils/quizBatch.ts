export function splitIntoBatchSizes(total: number, maxBatchSize = 8): number[] {
  const safeTotal = Math.max(0, Math.floor(total));
  const safeMax = Math.max(1, Math.floor(maxBatchSize));
  if (safeTotal === 0) return [];
  if (safeTotal <= safeMax) return [safeTotal];

  const batchCount = Math.ceil(safeTotal / safeMax);
  const baseSize = Math.floor(safeTotal / batchCount);
  const remainder = safeTotal % batchCount;

  const sizes: number[] = [];
  for (let i = 0; i < batchCount; i++) {
    sizes.push(baseSize + (i < remainder ? 1 : 0));
  }
  return sizes;
}

export function dedupeQuestionsByText<T extends { questionText: string }>(
  items: T[],
): T[] {
  const seen = new Set<string>();
  const result: T[] = [];
  for (const item of items) {
    const key = item.questionText.trim().toLowerCase().replace(/\s+/g, ' ');
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(item);
  }
  return result;
}
