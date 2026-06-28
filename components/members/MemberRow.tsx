'use client';

import { useState, useTransition } from 'react';
import { setMemberEmail, setMemberRole } from '@/app/members/actions';

export function MemberRow({
  member,
}: {
  member: { id: number; login: string; name: string | null; email: string | null; role: string };
}) {
  const [email, setEmail] = useState(member.email ?? '');
  const [isPending, startTransition] = useTransition();

  return (
    <tr className="border-b border-slate-100">
      <td className="px-3 py-2 text-sm text-slate-700">{member.login}</td>
      <td className="px-3 py-2 text-sm text-slate-500">{member.name ?? '—'}</td>
      <td className="px-3 py-2">
        <div className="flex items-center gap-2">
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="idp-email@example.com"
            className="w-56 rounded border border-slate-300 px-2 py-1 text-sm"
          />
          <button
            onClick={() => startTransition(() => setMemberEmail(member.id, email))}
            disabled={isPending}
            className="rounded bg-slate-700 px-2 py-1 text-xs text-white hover:bg-slate-600 disabled:opacity-50"
          >
            保存
          </button>
        </div>
      </td>
      <td className="px-3 py-2">
        <select
          value={member.role}
          onChange={(e) =>
            startTransition(() => setMemberRole(member.id, e.target.value))
          }
          disabled={isPending}
          className="rounded border border-slate-300 px-2 py-1 text-sm"
        >
          <option value="member">member</option>
          <option value="admin">admin</option>
        </select>
      </td>
    </tr>
  );
}
