/**
 * 各パネルに添える解釈の注意書き。
 * 「数字は評価ではなく対話のため」という設計憲法をUIに常設する。
 */
export function Guardrail({ children }: { children: React.ReactNode }) {
  return (
    <p className="mt-3 text-xs leading-relaxed text-slate-500">
      <span className="mr-1">💬</span>
      {children}
    </p>
  );
}
