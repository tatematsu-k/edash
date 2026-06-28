import type { ReviewComment } from '@/db/schema';

/**
 * レビューコメントの「有用性」をルールベースで近似するモジュール（純粋関数）。
 *
 * 思想（プロダクト憲法）: これはレビュアーを評価・ランキングするためではなく、
 * 「定型句ではない実のあるレビューがどれだけ行われているか」をチームの傾向として観るための近似値。
 * LLM スコアリングは MVP では行わず、まずルールベースで開始する。
 */

/**
 * 定型句・極端に短い内容を true と判定する。
 * 大文字小文字・前後空白・記号・絵文字を無視して判定する。
 *
 * 例: 'LGTM', 'lgtm ', '+1', '👍' -> true / 通常の長文レビュー -> false
 */
export function isBoilerplateComment(body: string): boolean {
  const normalized = body.trim().toLowerCase();
  if (normalized.length === 0) return true;

  // 記号・空白・代表的な絵文字を取り除き、本質的な内容だけを残す。
  // 例: '+1' -> '1', '👍' -> '', 'lgtm!' -> 'lgtm'
  const stripped = normalized.replace(
    /[\s!?.,:;\-_()[\]+*'"`#~/\\|@^=<>{} \u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2190}-\u{21FF}\u{2B00}-\u{2BFF}️]/gu,
    '',
  );

  // 絵文字・記号のみ（取り除いた結果が空）なら定型句扱い。
  if (stripped.length === 0) return true;

  // よくある定型句の語彙。語間の空白は上で除去済みなので連結形で持つ。
  const PHRASES = new Set([
    'lgtm',
    'lgtmthanks',
    'sgtm',
    'wfm',
    'nice',
    'nicework',
    'good',
    'goodjob',
    'great',
    'greatwork',
    'cool',
    'awesome',
    'perfect',
    'ok',
    'okay',
    'thanks',
    'thankyou',
    'ty',
    'done',
    'looksgood',
    'looksgoodtome',
    '1', // '+1'
  ]);
  if (PHRASES.has(stripped)) return true;

  // ごく短い（2文字以下）内容は実質的な指摘ではないとみなす。
  if (stripped.length <= 2) return true;

  return false;
}

// --- レビュー有用性スコアの重み配分 -------------------------------------------
// 根拠: 「コードが実際に変わったか」が最も強い有用性のシグナルなので triggeredChange を最大重みにする。
// 次いで、議論が解決まで至ったか(isResolved)、コードへ具体的に紐づいているか(hasInlineRef)、
// 周囲からの反応(reactionsCount)を補助シグナルとして加える。
// 重みの合計が 1.0 になるよう設計してあるため、加重和は自然に 0..1 に収まる。
const W_TRIGGERED_CHANGE = 0.5;
const W_RESOLVED = 0.2;
const W_INLINE_REF = 0.15;
const W_REACTIONS = 0.15;
// reactions は青天井なので上限でクリップしてから正規化する。
const REACTIONS_CAP = 3;

/**
 * レビューコメント1件の有用性スコア（0..1）。
 * 定型句は 0。そうでなければ各属性の加重和を 0..1 に正規化して返す。
 */
export function reviewUsefulnessScore(comment: ReviewComment): number {
  if (isBoilerplateComment(comment.body)) return 0;

  const reactionsNorm = Math.min(comment.reactionsCount, REACTIONS_CAP) / REACTIONS_CAP;
  const score =
    (comment.triggeredChange ? W_TRIGGERED_CHANGE : 0) +
    (comment.isResolved ? W_RESOLVED : 0) +
    (comment.hasInlineRef ? W_INLINE_REF : 0) +
    reactionsNorm * W_REACTIONS;

  return Math.min(1, Math.max(0, score));
}

/**
 * レビュアー(authorLogin)別に有用性を集計する。
 * 定型句は除外し、非定型句コメントの平均スコア(avgScore)と
 * 有用コメント数(usefulCount = score > 0 の件数)を返す。
 * usefulCount 降順でソートする。
 */
export function reviewUsefulnessByReviewer(
  comments: ReviewComment[],
): { reviewer: string; avgScore: number; usefulCount: number }[] {
  const acc = new Map<string, { sum: number; count: number; useful: number }>();

  for (const comment of comments) {
    if (isBoilerplateComment(comment.body)) continue;
    const score = reviewUsefulnessScore(comment);
    const entry = acc.get(comment.authorLogin) ?? { sum: 0, count: 0, useful: 0 };
    entry.sum += score;
    entry.count += 1;
    if (score > 0) entry.useful += 1;
    acc.set(comment.authorLogin, entry);
  }

  return [...acc.entries()]
    .map(([reviewer, e]) => ({
      reviewer,
      avgScore: e.count > 0 ? e.sum / e.count : 0,
      usefulCount: e.useful,
    }))
    .sort((a, b) => b.usefulCount - a.usefulCount);
}
