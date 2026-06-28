import 'dotenv/config';
import { eq } from 'drizzle-orm';
import { db } from '../db/client';
import { repositories } from '../db/schema';
import { createInstallationGraphql } from '../lib/github/auth';
import { collectRepo, type DbLike } from '../lib/github/collect';

/**
 * GitHub から実データを収集するエントリポイント。`npm run sync` / `make sync`。
 *
 * 必要な環境変数（.env）:
 *   GITHUB_APP_ID, GITHUB_APP_PRIVATE_KEY, GITHUB_INSTALLATION_ID, GITHUB_REPOS
 *   GITHUB_REPOS は "owner/name,owner/name" 形式。
 */

const REPO_INFO_QUERY = `
  query RepoInfo($owner: String!, $name: String!) {
    repository(owner: $owner, name: $name) {
      databaseId
      defaultBranchRef { name }
    }
  }
`;

interface RepoInfoResponse {
  repository: {
    databaseId: number;
    defaultBranchRef: { name: string } | null;
  };
}

function requireEnv(key: string): string {
  const v = process.env[key];
  if (!v) throw new Error(`Environment variable ${key} is required`);
  return v;
}

async function main() {
  const appId = requireEnv('GITHUB_APP_ID');
  const privateKey = requireEnv('GITHUB_APP_PRIVATE_KEY');
  const installationId = Number(requireEnv('GITHUB_INSTALLATION_ID'));
  const repoList = requireEnv('GITHUB_REPOS')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  if (repoList.length === 0) {
    throw new Error('GITHUB_REPOS contains no repositories');
  }

  const graphql = createInstallationGraphql({ appId, privateKey, installationId });

  for (const slug of repoList) {
    const [owner, name] = slug.split('/');
    if (!owner || !name) {
      console.warn(`Skipping invalid repo slug: ${slug}`);
      continue;
    }

    console.log(`\n=== Syncing ${slug} ===`);

    // リポジトリ情報を取得して repositories を upsert
    const info = await graphql<RepoInfoResponse>(REPO_INFO_QUERY, { owner, name });
    const defaultBranch = info.repository.defaultBranchRef?.name ?? 'main';

    const [repoRow] = await db
      .insert(repositories)
      .values({
        githubId: info.repository.databaseId,
        owner,
        name,
        fullName: slug,
        defaultBranch,
      })
      .onConflictDoUpdate({
        target: repositories.githubId,
        set: { owner, name, fullName: slug, defaultBranch },
      })
      .returning({ id: repositories.id });

    let repoId = repoRow?.id;
    if (repoId == null) {
      const existing = await db
        .select({ id: repositories.id })
        .from(repositories)
        .where(eq(repositories.fullName, slug));
      repoId = existing[0]?.id;
    }
    if (repoId == null) throw new Error(`Failed to resolve repoId for ${slug}`);

    // db は DbLike に構造的に適合するが、drizzleのリッチな型のため明示的にキャストする
    // （DbLike はテスト時のモック注入用に意図的に最小化された seam）。
    const { prCount } = await collectRepo({
      db: db as unknown as DbLike,
      graphql,
      owner,
      name,
      repoId,
    });
    console.log(`✅ ${slug}: synced ${prCount} PRs`);
  }

  console.log('\nSync complete.');
  process.exit(0);
}

main().catch((err) => {
  console.error('Sync failed:', err);
  process.exit(1);
});
