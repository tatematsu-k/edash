/**
 * 低レベルな統計ユーティリティ（純粋関数）。
 * 入力配列は破壊しない（必ずコピーしてからソートする）。
 */

/**
 * 中央値。空配列は0。要素数が偶数なら中央2値の平均。
 */
export function median(nums: number[]): number {
  if (nums.length === 0) return 0;
  const sorted = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return (sorted[mid - 1] + sorted[mid]) / 2;
  }
  return sorted[mid];
}

/**
 * パーセンタイル（線形補間方式 / R-7, Excel PERCENTILE.INC 相当）。
 * p は 0..100。範囲外は 0..100 にクリップする。空配列は0。
 */
export function percentile(nums: number[], p: number): number {
  if (nums.length === 0) return 0;
  const sorted = [...nums].sort((a, b) => a - b);
  if (sorted.length === 1) return sorted[0];
  const clampedP = Math.min(100, Math.max(0, p));
  const rank = (clampedP / 100) * (sorted.length - 1);
  const lower = Math.floor(rank);
  const upper = Math.ceil(rank);
  if (lower === upper) return sorted[lower];
  const weight = rank - lower;
  return sorted[lower] * (1 - weight) + sorted[upper] * weight;
}
