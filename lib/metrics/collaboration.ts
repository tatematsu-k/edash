import type { Review } from '@/db/schema';

/**
 * 協働（レビュー負荷の偏り）の指標（純粋関数）。
 *
 * 思想（プロダクト憲法）: これは個人を責めるためではなく、
 * 「レビューが特定の人に集中していないか = 段階的にレビューできる人を増やせているか」を観るための鏡。
 */

/**
 * レビュアー別のレビュー数から HHI（ハーフィンダール指数）を計算する。
 *   hhi = Σ(share^2)   share = 各レビュアーの占有率
 * 1人に集中すると 1 に近づき、n人で均等だと 1/n に近づく（理論上の下限）。
 * perReviewer は count 降順。空配列なら { hhi: 0, perReviewer: [] }。
 */
export function reviewerConcentration(reviews: Review[]): {
  hhi: number;
  perReviewer: { reviewer: string; count: number }[];
} {
  if (reviews.length === 0) {
    return { hhi: 0, perReviewer: [] };
  }

  const counts = new Map<string, number>();
  for (const review of reviews) {
    counts.set(review.reviewerLogin, (counts.get(review.reviewerLogin) ?? 0) + 1);
  }

  const total = reviews.length;
  let hhi = 0;
  for (const count of counts.values()) {
    const share = count / total;
    hhi += share * share;
  }

  const perReviewer = [...counts.entries()]
    .map(([reviewer, count]) => ({ reviewer, count }))
    .sort((a, b) => b.count - a.count);

  return { hhi, perReviewer };
}
