/** Axis label for an amount in 10k yen, never rounded to another number: 2500 → "2,500万", 12500 → "1.25億" */
export function formatAxis(v: number): string {
  if (Math.abs(v) >= 10000) return `${Number((v / 10000).toFixed(2))}億`;
  return `${v.toLocaleString("ja-JP")}万`;
}

/** Round ticks (steps of 1, 2, 2.5 or 5 times a power of ten) that cover the values from min to max */
export function niceTicks(min: number, max: number): number[] {
  const rough = Math.max(max - min, 1) / 5;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = power * [1, 2, 2.5, 5, 10].find((m) => m * power >= rough)!;
  const first = Math.floor(min / step);
  const last = Math.ceil(max / step);
  return Array.from({ length: Math.max(last - first, 1) + 1 }, (_, i) => (first + i) * step);
}
