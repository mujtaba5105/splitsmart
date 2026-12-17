import type { Stats } from "@/lib/api";
import { formatMoney } from "@/lib/money";

function Bars({ rows }: { rows: { label: string; cents: number }[] }) {
  const max = Math.max(...rows.map((r) => r.cents), 1);
  return (
    <ul className="space-y-2">
      {rows.map((r) => (
        <li key={r.label} className="grid grid-cols-[7rem_1fr_6rem] items-center gap-3 text-sm">
          <span className="truncate">{r.label}</span>
          <span className="h-3 rounded-sm bg-line" aria-hidden>
            <span className="block h-3 rounded-sm bg-brand" style={{ width: `${(r.cents / max) * 100}%` }} />
          </span>
          <span className="text-right tabular-nums">{formatMoney(r.cents)}</span>
        </li>
      ))}
    </ul>
  );
}

export function StatsPanel({ stats }: { stats: Stats }) {
  if (stats.totalCents === 0) return <p className="text-muted">Spending charts appear after the first expense.</p>;
  return (
    <div className="grid gap-8 md:grid-cols-2">
      <div>
        <h3 className="mb-3 font-semibold">By category</h3>
        <Bars rows={stats.byCategory.map((c) => ({ label: c.category, cents: c.totalCents }))} />
      </div>
      <div>
        <h3 className="mb-3 font-semibold">By month</h3>
        <Bars rows={stats.byMonth.map((m) => ({ label: m.month, cents: m.totalCents }))} />
      </div>
    </div>
  );
}
