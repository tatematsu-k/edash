'use server';

import { revalidatePath } from 'next/cache';
import { eq } from 'drizzle-orm';
import { db } from '@/db/client';
import { members } from '@/db/schema';
import { requireAdmin } from '@/lib/auth/guard';

export async function setMemberEmail(memberId: number, email: string) {
  await requireAdmin();
  const trimmed = email.trim();
  await db
    .update(members)
    .set({ email: trimmed === '' ? null : trimmed })
    .where(eq(members.id, memberId));
  revalidatePath('/members');
}

export async function setMemberRole(memberId: number, role: string) {
  await requireAdmin();
  const next = role === 'admin' ? 'admin' : 'member';
  await db.update(members).set({ role: next }).where(eq(members.id, memberId));
  revalidatePath('/members');
}
