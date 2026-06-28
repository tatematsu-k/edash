/**
 * 指標算出モジュールの公開 API。
 * すべて副作用のない純粋関数で、DB 接続や GitHub の知識を持たない。
 * 入力は db/schema の推論型（正規化テーブルの行）、出力はシリアライズ可能なプレーンオブジェクト。
 */

export { median, percentile } from './stats';

export {
  isBoilerplateComment,
  reviewUsefulnessScore,
  reviewUsefulnessByReviewer,
} from './comments';

export {
  prSizeBucket,
  firstReviewLatencyMs,
  cycleTimeMs,
  throughputByWeek,
  cycleTimeSummary,
  firstReviewLatencySummary,
  prSizeDistribution,
} from './pullRequests';
export type { PrSizeBucket } from './pullRequests';

export { reviewerConcentration } from './collaboration';
