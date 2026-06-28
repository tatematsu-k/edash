import 'dotenv/config';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import {
  repositories,
  members,
  teams,
  teamRepositories,
  teamMemberships,
  pullRequests,
  reviews,
  reviewComments,
} from './schema';

/**
 * デモ用シードデータ。
 * 指標が映えるよう、リードタイム・PRサイズ・レビュー分散・コメント有用性に
 * 現実的なばらつきを持たせる。再現性のため簡易PRNG(mulberry32)を使う。
 */

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rand = mulberry32(20260628);
const pick = <T>(arr: T[]): T => arr[Math.floor(rand() * arr.length)];
const between = (min: number, max: number) => min + rand() * (max - min);
const intBetween = (min: number, max: number) => Math.floor(between(min, max + 1));
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

const MEMBERS = [
  { login: 'alice', name: 'Alice' },
  { login: 'bob', name: 'Bob' },
  { login: 'carol', name: 'Carol' },
  { login: 'dave', name: 'Dave' },
  { login: 'erin', name: 'Erin' },
];

const REPOS = [
  { owner: 'demo-org', name: 'web-app' },
  { owner: 'demo-org', name: 'api-server' },
  { owner: 'demo-org', name: 'mobile' },
];

const BOILERPLATE = ['LGTM 👍', '+1', 'nice', '👍', 'lgtm'];
const SUBSTANTIVE = [
  'この関数は責務が多すぎるので分割した方が読みやすいと思います',
  'ここはnullの可能性があるのでガードを入れてもらえますか',
  'テストケースに境界値を追加してほしいです',
  'この命名だと意図が伝わりにくいかも。例えばこういう名前はどうでしょう',
  'N+1になりそうなのでeager loadを検討しましょう',
];

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error('DATABASE_URL is not set');

  const client = postgres(connectionString, { max: 1 });
  const db = drizzle(client);

  console.log('Clearing existing data...');
  await db.delete(reviewComments);
  await db.delete(reviews);
  await db.delete(pullRequests);
  await db.delete(teamMemberships);
  await db.delete(teamRepositories);
  await db.delete(teams);
  await db.delete(members);
  await db.delete(repositories);

  // 基準日（最新PRがこの少し前）
  const now = Date.now();

  console.log('Seeding members...');
  const insertedMembers = await db
    .insert(members)
    .values(
      MEMBERS.map((m, i) => ({
        githubId: 1000 + i,
        login: m.login,
        name: m.name,
        avatarUrl: null,
        // デモ用のemailとrole。alice を管理者(EM)に。
        email: `${m.login}@example.com`,
        role: m.login === 'alice' ? 'admin' : 'member',
      })),
    )
    .returning();

  console.log('Seeding repositories...');
  const insertedRepos = await db
    .insert(repositories)
    .values(
      REPOS.map((r, i) => ({
        githubId: 2000 + i,
        owner: r.owner,
        name: r.name,
        fullName: `${r.owner}/${r.name}`,
        defaultBranch: 'main',
      })),
    )
    .returning();

  // サンプルチーム: web-app と api-server を束ね、横断集計を確認できるようにする。
  console.log('Seeding sample team...');
  const [team] = await db
    .insert(teams)
    .values({ slug: 'platform', name: 'Platform Team' })
    .returning();
  await db.insert(teamRepositories).values(
    insertedRepos
      .filter((r) => r.name === 'web-app' || r.name === 'api-server')
      .map((r) => ({ teamId: team.id, repoId: r.id })),
  );
  await db.insert(teamMemberships).values(
    insertedMembers
      .filter((m) => ['alice', 'bob', 'carol'].includes(m.login))
      .map((m) => ({ teamId: team.id, memberId: m.id })),
  );

  // レビュアー分散を偏らせる: alice/bob にレビューが集中（バス係数が高く出る）
  const reviewerWeights: { login: string; weight: number }[] = [
    { login: 'alice', weight: 5 },
    { login: 'bob', weight: 4 },
    { login: 'carol', weight: 2 },
    { login: 'dave', weight: 1 },
    { login: 'erin', weight: 1 },
  ];
  const weightedReviewers: string[] = reviewerWeights.flatMap((r) =>
    Array.from({ length: r.weight }, () => r.login),
  );

  let githubIdCounter = 100000;
  const prCount = 90;

  console.log(`Seeding ${prCount} pull requests with reviews and comments...`);
  for (const repo of insertedRepos) {
    for (let n = 1; n <= prCount; n++) {
      const author = pick(MEMBERS).login;
      const ageDays = between(1, 120); // 過去120日に分散
      const createdAt = new Date(now - ageDays * DAY);

      // PRサイズ: 多くは小さめ、たまに巨大（指数的分布）
      const sizeBase = Math.pow(rand(), 2); // 0寄り
      const additions = Math.floor(5 + sizeBase * 800);
      const deletions = Math.floor(sizeBase * 300);
      const changedFiles = Math.max(1, Math.floor((additions + deletions) / 80));

      // 初回レビューまでの待ち時間: 多くは数時間〜2日、たまに長期滞留
      const reviewed = rand() > 0.12; // 12%はレビュー無し（OPEN/未着手）
      const latencyH = between(1, 60) + (rand() > 0.85 ? between(60, 240) : 0);
      const firstReviewAt = reviewed
        ? new Date(createdAt.getTime() + latencyH * HOUR)
        : null;

      // マージ: レビュー済みの大半はマージ
      const merged = reviewed && rand() > 0.15;
      const reviewingH = between(2, 72);
      const mergedAt = merged
        ? new Date((firstReviewAt as Date).getTime() + reviewingH * HOUR)
        : null;
      const state = merged ? 'MERGED' : reviewed ? 'OPEN' : 'OPEN';

      const reopenedCount = rand() > 0.92 ? intBetween(1, 2) : 0;
      const updatedAt = mergedAt ?? firstReviewAt ?? createdAt;

      const [pr] = await db
        .insert(pullRequests)
        .values({
          githubId: githubIdCounter++,
          repoId: repo.id,
          number: n,
          authorLogin: author,
          title: `[${repo.name}] change #${n}`,
          state,
          additions,
          deletions,
          changedFiles,
          reopenedCount,
          createdAt,
          firstReviewAt,
          mergedAt,
          closedAt: mergedAt,
          updatedAt,
        })
        .returning();

      if (!reviewed || !firstReviewAt) continue;

      // レビュー: 1〜3件、偏ったレビュアー分布
      const numReviews = intBetween(1, 3);
      for (let r = 0; r < numReviews; r++) {
        let reviewer = pick(weightedReviewers);
        if (reviewer === author) reviewer = pick(weightedReviewers);
        const submittedAt = new Date(
          firstReviewAt.getTime() + r * between(1, 12) * HOUR,
        );
        await db.insert(reviews).values({
          githubId: githubIdCounter++,
          prId: pr.id,
          reviewerLogin: reviewer,
          state: pick(['APPROVED', 'COMMENTED', 'CHANGES_REQUESTED']),
          submittedAt,
        });
      }

      // レビューコメント: 0〜6件、有用性にばらつき
      const numComments = intBetween(0, 6);
      for (let c = 0; c < numComments; c++) {
        let reviewer = pick(weightedReviewers);
        if (reviewer === author) reviewer = pick(weightedReviewers);
        const isBoilerplate = rand() > 0.55;
        const body = isBoilerplate ? pick(BOILERPLATE) : pick(SUBSTANTIVE);
        const hasInlineRef = !isBoilerplate && rand() > 0.4;
        const isResolved = !isBoilerplate && rand() > 0.5;
        const triggeredChange = !isBoilerplate && rand() > 0.55;
        const reactionsCount = rand() > 0.7 ? intBetween(1, 4) : 0;
        await db.insert(reviewComments).values({
          githubId: githubIdCounter++,
          prId: pr.id,
          authorLogin: reviewer,
          body,
          length: body.length,
          hasInlineRef,
          isResolved,
          reactionsCount,
          triggeredChange,
          createdAt: new Date(firstReviewAt.getTime() + c * 30 * 60 * 1000),
        });
      }
    }
  }

  console.log('Seed complete.');
  await client.end();
}

main().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
