"use client";

import { use, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AppShell } from "@/components/AppShell";
import { ExpenseForm } from "@/components/ExpenseForm";
import { StatsPanel } from "@/components/Stats";
import { api, downloadCsv, type Balances, type Expense, type GroupDetail, type Settlement, type Stats } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatMoney } from "@/lib/money";
import { useGroupSocket } from "@/lib/useGroupSocket";

const date = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });

function Group({ groupId }: { groupId: string }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [adding, setAdding] = useState(false);
  const [copied, setCopied] = useState(false);
  const [uploadError, setUploadError] = useState("");

  const group = useQuery({ queryKey: ["group", groupId, "details"], queryFn: () => api<{ group: GroupDetail }>(`/api/groups/${groupId}`) });
  const balances = useQuery({ queryKey: ["group", groupId, "balances"], queryFn: () => api<Balances>(`/api/groups/${groupId}/balances`) });
  const expenses = useQuery({ queryKey: ["group", groupId, "expenses"], queryFn: () => api<{ expenses: Expense[] }>(`/api/groups/${groupId}/expenses`) });
  const settlements = useQuery({ queryKey: ["group", groupId, "settlements"], queryFn: () => api<{ settlements: Settlement[] }>(`/api/groups/${groupId}/settlements`) });
  const stats = useQuery({ queryKey: ["group", groupId, "stats"], queryFn: () => api<Stats>(`/api/groups/${groupId}/stats`) });

  useGroupSocket(groupId, !!group.data);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["group", groupId] });
  const settle = useMutation({
    mutationFn: (p: { toUserId: string; amountCents: number }) => api(`/api/groups/${groupId}/settlements`, { body: p }),
    onSuccess: refresh,
  });
  const remove = useMutation({ mutationFn: (id: string) => api(`/api/groups/${groupId}/expenses/${id}`, { method: "DELETE" }), onSuccess: refresh });

  if (group.error) return <p role="alert" className="text-owe">{group.error.message}</p>;
  if (!group.data || !user) return <p className="text-muted">Loading group…</p>;

  const { members, name, inviteCode } = group.data.group;
  const nameOf = (id: string) => (id === user.id ? "You" : members.find((m) => m.id === id)?.name ?? "Someone");
  const mine = balances.data?.balances.find((b) => b.userId === user.id)?.netCents ?? 0;
  const inviteLink = typeof window === "undefined" ? "" : `${window.location.origin}/join/${inviteCode}`;

  async function uploadReceipt(expenseId: string, file: File) {
    setUploadError("");
    const form = new FormData();
    form.append("receipt", file);
    try {
      await api(`/api/groups/${groupId}/expenses/${expenseId}/receipt`, { form });
      refresh();
    } catch (e) {
      setUploadError(e instanceof Error ? e.message : "Upload failed");
    }
  }

  return (
    <div className="space-y-10">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">{name}</h1>
          <p className="mt-1 text-muted">{members.map((m) => nameOf(m.id)).join(", ")}</p>
        </div>
        <div className="flex gap-2">
          <button className="btn-quiet" onClick={() => navigator.clipboard.writeText(inviteLink).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); })}>
            {copied ? "Link copied" : "Copy invite link"}
          </button>
          <button className="btn-quiet" onClick={() => downloadCsv(groupId)}>Export CSV</button>
        </div>
      </header>

      <section aria-labelledby="balance-heading">
        <h2 id="balance-heading" className="sr-only">Balances</h2>
        <p className={`text-5xl font-bold tracking-tight md:text-6xl ${mine > 0 ? "text-owed" : mine < 0 ? "text-owe" : ""}`}>
          {mine > 0 ? `You are owed ${formatMoney(mine)}` : mine < 0 ? `You owe ${formatMoney(-mine)}` : "You're all settled up"}
        </p>

        {balances.data && balances.data.transfers.length > 0 && (
          <div className="mt-6 rounded-lg border border-line bg-surface p-5">
            <h3 className="font-semibold">Settle the whole group in {balances.data.transfers.length} {balances.data.transfers.length === 1 ? "payment" : "payments"}</h3>
            <ul className="mt-3 space-y-2">
              {balances.data.transfers.map((t) => (
                <li key={`${t.from}-${t.to}`} className="flex items-center justify-between gap-3">
                  <span><strong>{nameOf(t.from)}</strong> {t.from === user.id ? "pay" : "pays"} <strong>{nameOf(t.to)}</strong> {formatMoney(t.amountCents)}</span>
                  {t.from === user.id && (
                    <button className="btn-primary" disabled={settle.isPending} onClick={() => settle.mutate({ toUserId: t.to, amountCents: t.amountCents })}>Record payment</button>
                  )}
                </li>
              ))}
            </ul>
            {settle.error && <p role="alert" className="mt-2 text-sm text-owe">{settle.error.message}</p>}
          </div>
        )}

        <ul className="mt-6 grid gap-x-8 sm:grid-cols-2">
          {balances.data?.balances.map((b) => (
            <li key={b.userId} className="flex justify-between border-b border-line py-2">
              <span>{nameOf(b.userId)}</span>
              <span className={`tabular-nums ${b.netCents > 0 ? "text-owed" : b.netCents < 0 ? "text-owe" : "text-muted"}`}>
                {b.netCents > 0 ? `is owed ${formatMoney(b.netCents)}` : b.netCents < 0 ? `owes ${formatMoney(-b.netCents)}` : "settled"}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="expenses-heading">
        <div className="mb-4 flex items-center justify-between">
          <h2 id="expenses-heading" className="text-xl font-semibold">Expenses</h2>
          {!adding && <button className="btn-primary" onClick={() => setAdding(true)}>Add expense</button>}
        </div>
        {adding && <div className="mb-6"><ExpenseForm groupId={groupId} members={members} meId={user.id} onDone={() => setAdding(false)} /></div>}
        {uploadError && <p role="alert" className="mb-3 text-sm text-owe">{uploadError}</p>}

        <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
          {expenses.data?.expenses.length === 0 && <li className="p-4 text-muted">No expenses yet. Add the first one to start tracking who owes what.</li>}
          {expenses.data?.expenses.map((e) => (
            <li key={e.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div>
                <p className="font-semibold">{e.description}</p>
                <p className="text-sm text-muted">{nameOf(e.paidBy.id)} paid on {date(e.createdAt)}, {e.category}, split between {e.splits.length}</p>
              </div>
              <div className="flex items-center gap-3">
                <span className="font-semibold tabular-nums">{formatMoney(e.amountCents)}</span>
                {e.receiptUrl ? (
                  <a href={e.receiptUrl} target="_blank" rel="noreferrer" className="text-sm text-brand underline">Receipt</a>
                ) : (
                  <label className="cursor-pointer text-sm text-brand underline">
                    Attach receipt
                    <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="sr-only" onChange={(ev) => ev.target.files?.[0] && uploadReceipt(e.id, ev.target.files[0])} />
                  </label>
                )}
                {e.paidBy.id === user.id && (
                  <button className="text-sm text-owe underline" onClick={() => confirm(`Delete "${e.description}"?`) && remove.mutate(e.id)}>Delete</button>
                )}
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="payments-heading">
        <h2 id="payments-heading" className="mb-4 text-xl font-semibold">Payments</h2>
        <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
          {settlements.data?.settlements.length === 0 && <li className="p-4 text-muted">No payments recorded yet.</li>}
          {settlements.data?.settlements.map((s) => (
            <li key={s.id} className="flex justify-between p-4">
              <span>{nameOf(s.from.id)} paid {nameOf(s.to.id)}</span>
              <span className="tabular-nums text-muted">{formatMoney(s.amountCents)} on {date(s.createdAt)}</span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="spending-heading">
        <h2 id="spending-heading" className="mb-4 text-xl font-semibold">Spending{stats.data ? `, ${formatMoney(stats.data.totalCents)} in total` : ""}</h2>
        {stats.data && <StatsPanel stats={stats.data} />}
      </section>
    </div>
  );
}

export default function GroupPage({ params }: { params: Promise<{ groupId: string }> }) {
  const { groupId } = use(params);
  return <AppShell><Group groupId={groupId} /></AppShell>;
}
