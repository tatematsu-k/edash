/**
 * 表示用フォーマッタ（純粋関数）。
 */

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** ミリ秒を人間に読みやすい期間文字列にする（例: "2.3日", "5.1時間", "42分"）。 */
export function formatDuration(ms: number | null | undefined): string {
  if (ms == null) return '—';
  if (ms < HOUR) return `${Math.round(ms / (60 * 1000))}分`;
  if (ms < DAY) return `${(ms / HOUR).toFixed(1)}時間`;
  return `${(ms / DAY).toFixed(1)}日`;
}

/** ミリ秒を時間(h)の数値に変換（チャートの数値軸用）。 */
export function msToHours(ms: number | null | undefined): number {
  if (ms == null) return 0;
  return Math.round((ms / HOUR) * 10) / 10;
}

/** 0..1 のスコアをパーセント表示にする。 */
export function formatScore(score: number): string {
  return `${Math.round(score * 100)}%`;
}
