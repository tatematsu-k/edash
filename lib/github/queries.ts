/**
 * PR 一覧取得用 GraphQL クエリ。
 *
 * 設計方針（design 6章）: 1 PR に reviews / reviewThreads / additions など必要な
 * ネストを一括取得し、REST 換算の往復とレートコストを抑える。
 * `rateLimit` をクエリ末尾に含め、収集側で残量に応じた待機を行う。
 *
 * 変数:
 * - $owner: リポジトリオーナー
 * - $name: リポジトリ名
 * - $first: 1 ページのPR件数（推奨 25〜50、GraphQL の first は 1〜100）
 * - $after: カーソル（初回は null）
 */
export const PULL_REQUESTS_QUERY = /* GraphQL */ `
  query PullRequests($owner: String!, $name: String!, $first: Int!, $after: String) {
    repository(owner: $owner, name: $name) {
      pullRequests(
        first: $first
        after: $after
        orderBy: { field: UPDATED_AT, direction: DESC }
      ) {
        pageInfo {
          hasNextPage
          endCursor
        }
        nodes {
          number
          databaseId
          title
          state
          author {
            login
          }
          additions
          deletions
          changedFiles
          createdAt
          mergedAt
          closedAt
          updatedAt
          reviews(first: 50) {
            nodes {
              databaseId
              author {
                login
              }
              state
              submittedAt
            }
          }
          reviewThreads(first: 50) {
            nodes {
              isResolved
              comments(first: 20) {
                nodes {
                  databaseId
                  author {
                    login
                  }
                  body
                  path
                  createdAt
                  reactions {
                    totalCount
                  }
                }
              }
            }
          }
          timelineItems(itemTypes: [REOPENED_EVENT], first: 10) {
            nodes {
              __typename
            }
          }
        }
      }
    }
    rateLimit {
      cost
      remaining
      resetAt
    }
  }
`;
