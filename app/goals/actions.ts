'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { eq } from 'drizzle-orm';
import { requireViewer, requireAdmin } from '@/lib/auth/guard';
import { db } from '@/db/client';
import { goals, members } from '@/db/schema';
import { createGoal, deleteGoal, type NewGoalInput } from '@/lib/goals/repo';
import {
  METRIC_UNITS,
  METRIC_DEFAULT_DIRECTION,
  type MetricKey,
} from '@/lib/goals/metrics';
import { quarterPeriod } from '@/lib/goals/format';

/** FormData から文字列を取り出し、空文字は null にする。 */
function strOrNull(formData: FormData, key: string): string | null {
  const v = String(formData.get(key) ?? '').trim();
  return v === '' ? null : v;
}

/** FormData から数値を取り出す。空・非数値は null。 */
function numOrNull(formData: FormData, key: string): number | null {
  const raw = strOrNull(formData, key);
  if (raw === null) return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export async function createGoalAction(formData: FormData) {
  const viewer = await requireViewer();

  const scope = String(formData.get('scope') ?? 'personal') === 'team' ? 'team' : 'personal';
  const metricKey = String(formData.get('metricKey') ?? '') as MetricKey;
  const directionRaw = strOrNull(formData, 'direction');
  const direction: 'increase' | 'decrease' =
    directionRaw === 'increase' || directionRaw === 'decrease'
      ? directionRaw
      : METRIC_DEFAULT_DIRECTION[metricKey];
  const targetValue = numOrNull(formData, 'targetValue');
  const guardrailMetricKey = strOrNull(formData, 'guardrailMetricKey');
  const note = strOrNull(formData, 'note');
  const unit = METRIC_UNITS[metricKey];
  const { periodStart, periodEnd } = quarterPeriod(new Date());

  const base = {
    metricKey,
    direction,
    targetValue,
    unit,
    periodType: 'quarter' as const,
    periodStart,
    periodEnd,
    guardrailMetricKey,
    note,
    createdBy: viewer.email,
  };

  let input: NewGoalInput;

  if (scope === 'team') {
    await requireAdmin();
    input = {
      ...base,
      scope: 'team',
      teamId: numOrNull(formData, 'teamId'),
      repoId: numOrNull(formData, 'repoId'),
      memberId: null,
      visibility: 'shared',
    };
  } else {
    // 個人目標: 本人の login から member を解決
    if (!viewer.login) {
      redirect('/goals?error=no-member');
    }
    const rows = await db
      .select({ id: members.id })
      .from(members)
      .where(eq(members.login, viewer.login))
      .limit(1);
    const memberId = rows[0]?.id ?? null;
    if (memberId === null) {
      redirect('/goals?error=no-member');
    }
    input = {
      ...base,
      scope: 'personal',
      teamId: null,
      repoId: null,
      memberId,
      visibility: 'private',
    };
  }

  await createGoal(input);
  revalidatePath('/goals');
  redirect('/goals');
}

export async function deleteGoalAction(id: number) {
  const viewer = await requireViewer();

  const rows = await db.select().from(goals).where(eq(goals.id, id)).limit(1);
  const goal = rows[0];
  if (!goal) {
    redirect('/goals?error=not-found');
  }

  const isAdmin = viewer.role === 'admin';

  if (goal.scope === 'team') {
    await requireAdmin();
  } else {
    // 個人目標: 本人 または admin のみ削除可
    let ownerLogin: string | null = null;
    if (goal.memberId != null) {
      const memberRows = await db
        .select({ login: members.login })
        .from(members)
        .where(eq(members.id, goal.memberId))
        .limit(1);
      ownerLogin = memberRows[0]?.login ?? null;
    }
    const isOwner = ownerLogin != null && ownerLogin === viewer.login;
    if (!isOwner && !isAdmin) {
      redirect('/goals?error=forbidden');
    }
  }

  await deleteGoal(id);
  revalidatePath('/goals');
  redirect('/goals');
}
