/**
 * レート制限の待機判定ロジック（純粋関数）。
 * GraphQL レスポンスの `rateLimit { remaining, resetAt }` を入力に使う。
 */

/** resetAt（ISO文字列）までの残りミリ秒。既に過ぎていれば 0。 */
export function msUntilReset(resetAtIso: string, now: number): number {
  const resetMs = new Date(resetAtIso).getTime();
  return Math.max(0, resetMs - now);
}

/** remaining が threshold（既定 100）未満なら待機すべき。 */
export function shouldThrottle(remaining: number, threshold = 100): boolean {
  return remaining < threshold;
}
