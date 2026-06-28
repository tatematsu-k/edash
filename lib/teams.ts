import { eq, asc } from 'drizzle-orm';
import { db } from '@/db/client';
import { teams, teamRepositories, teamMemberships } from '@/db/schema';

/**
 * チーム関連のDB操作（クエリ層）。
 * 純粋なDB操作関数として実装し、認可・revalidate は Server Actions 側で行う。
 */

export interface TeamInput {
  slug: string;
  name: string;
}

export async function listTeams(): Promise<{ id: number; slug: string; name: string }[]> {
  return db
    .select({ id: teams.id, slug: teams.slug, name: teams.name })
    .from(teams)
    .orderBy(asc(teams.name));
}

export async function getTeam(
  id: number,
): Promise<{
  team: { id: number; slug: string; name: string };
  repoIds: number[];
  memberIds: number[];
} | null> {
  const [team] = await db
    .select({ id: teams.id, slug: teams.slug, name: teams.name })
    .from(teams)
    .where(eq(teams.id, id))
    .limit(1);

  if (!team) return null;

  const repoRows = await db
    .select({ repoId: teamRepositories.repoId })
    .from(teamRepositories)
    .where(eq(teamRepositories.teamId, id));

  const memberRows = await db
    .select({ memberId: teamMemberships.memberId })
    .from(teamMemberships)
    .where(eq(teamMemberships.teamId, id));

  return {
    team,
    repoIds: repoRows.map((r) => r.repoId),
    memberIds: memberRows.map((m) => m.memberId),
  };
}

export async function createTeam(input: TeamInput): Promise<number> {
  const [row] = await db
    .insert(teams)
    .values({ slug: input.slug, name: input.name })
    .returning({ id: teams.id });
  return row.id;
}

export async function updateTeam(id: number, input: TeamInput): Promise<void> {
  await db
    .update(teams)
    .set({ slug: input.slug, name: input.name })
    .where(eq(teams.id, id));
}

export async function deleteTeam(id: number): Promise<void> {
  await db.delete(teams).where(eq(teams.id, id));
}

/**
 * team_repositories を全削除→再挿入するシンプルな同期。
 */
export async function setTeamRepositories(teamId: number, repoIds: number[]): Promise<void> {
  await db.delete(teamRepositories).where(eq(teamRepositories.teamId, teamId));
  const unique = Array.from(new Set(repoIds));
  if (unique.length > 0) {
    await db.insert(teamRepositories).values(unique.map((repoId) => ({ teamId, repoId })));
  }
}

/**
 * team_memberships を全削除→再挿入するシンプルな同期。
 */
export async function setTeamMembers(teamId: number, memberIds: number[]): Promise<void> {
  await db.delete(teamMemberships).where(eq(teamMemberships.teamId, teamId));
  const unique = Array.from(new Set(memberIds));
  if (unique.length > 0) {
    await db.insert(teamMemberships).values(unique.map((memberId) => ({ teamId, memberId })));
  }
}
