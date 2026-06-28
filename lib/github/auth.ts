import { createAppAuth } from '@octokit/auth-app';
import { graphql } from '@octokit/graphql';

/**
 * GitHub App の Installation Token で認証済みの graphql 関数を返す。
 *
 * - `@octokit/auth-app` の `createAppAuth` が App JWT -> Installation Token の
 *   発行・キャッシュ・期限切れ前の再発行を内部で処理する。
 * - `auth.hook` を graphql のリクエストフックに差し込むことで、各リクエスト時に
 *   必要なトークンが自動付与される（長時間バッチでのトークン失効に対応）。
 * - 環境変数経由で秘密鍵を渡すと改行が `\n` にエスケープされるため、実改行へ復元する。
 */
export function createInstallationGraphql(opts: {
  appId: string;
  privateKey: string;
  installationId: number;
}): typeof graphql {
  const auth = createAppAuth({
    appId: opts.appId,
    privateKey: opts.privateKey.replace(/\\n/g, '\n'),
    installationId: opts.installationId,
  });

  return graphql.defaults({
    request: {
      hook: auth.hook,
    },
  });
}
