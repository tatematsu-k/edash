'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireAdmin } from '@/lib/auth/guard';
import {
  createTeam,
  updateTeam,
  deleteTeam,
  setTeamRepositories,
  setTeamMembers,
} from '@/lib/teams';

/** name から簡易 slug を生成（小文字化・空白を - に・許容外文字を除去）。 */
function slugify(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

export async function createTeamAction(formData: FormData) {
  await requireAdmin();
  const name = String(formData.get('name') ?? '').trim();
  const slugRaw = String(formData.get('slug') ?? '').trim();

  if (!name) {
    redirect('/teams?error=name');
  }

  const slug = slugRaw !== '' ? slugify(slugRaw) : slugify(name);
  if (!slug) {
    redirect('/teams?error=slug');
  }

  let id: number;
  try {
    id = await createTeam({ slug, name });
  } catch {
    // slug の一意制約違反など
    redirect('/teams?error=duplicate');
  }

  revalidatePath('/teams');
  redirect(`/teams/${id}`);
}

export async function updateTeamAction(formData: FormData) {
  await requireAdmin();
  const teamId = Number(formData.get('teamId'));
  const name = String(formData.get('name') ?? '').trim();
  const slugRaw = String(formData.get('slug') ?? '').trim();

  if (!Number.isFinite(teamId) || !name) {
    redirect(`/teams/${teamId}?error=name`);
  }

  const slug = slugRaw !== '' ? slugify(slugRaw) : slugify(name);
  if (!slug) {
    redirect(`/teams/${teamId}?error=slug`);
  }

  try {
    await updateTeam(teamId, { slug, name });
  } catch {
    redirect(`/teams/${teamId}?error=duplicate`);
  }

  revalidatePath('/teams');
  revalidatePath(`/teams/${teamId}`);
  redirect(`/teams/${teamId}`);
}

export async function deleteTeamAction(teamId: number) {
  await requireAdmin();
  await deleteTeam(teamId);
  revalidatePath('/teams');
  revalidatePath('/');
  redirect('/teams');
}

export async function setTeamRepositoriesAction(teamId: number, repoIds: number[]) {
  await requireAdmin();
  await setTeamRepositories(teamId, repoIds);
  revalidatePath(`/teams/${teamId}`);
  revalidatePath('/');
}

export async function setTeamMembersAction(teamId: number, memberIds: number[]) {
  await requireAdmin();
  await setTeamMembers(teamId, memberIds);
  revalidatePath(`/teams/${teamId}`);
  revalidatePath('/');
}
