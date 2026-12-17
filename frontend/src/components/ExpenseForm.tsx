"use client";

import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api, type Member } from "@/lib/api";
import { formatMoney, parseMoney } from "@/lib/money";

const CATEGORIES = ["General", "Food", "Transport", "Stay", "Groceries", "Entertainment", "Utilities"];
type SplitType = "EQUAL" | "PERCENT" | "EXACT";

export function ExpenseForm({ groupId, members, meId, onDone }: { groupId: string; members: Member[]; meId: string; onDone: () => void }) {
  const queryClient = useQueryClient();
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [paidById, setPaidById] = useState(meId);
  const [category, setCategory] = useState("General");
  const [splitType, setSplitType] = useState<SplitType>("EQUAL");
  const [included, setIncluded] = useState<Record<string, boolean>>(() => Object.fromEntries(members.map((m) => [m.id, true])));
  const [values, setValues] = useState<Record<string, string>>({});
  const [error, setError] = useState("");

  const total = parseMoney(amount);
  const chosen = members.filter((m) => included[m.id]);
  const entered = chosen.reduce((sum, m) => sum + (splitType === "PERCENT" ? Number(values[m.id] || 0) : (parseMoney(values[m.id] ?? "") ?? 0)), 0);

  const save = useMutation({
    mutationFn: (body: unknown) => api(`/api/groups/${groupId}/expenses`, { body }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["group", groupId] });
      onDone();
    },
    onError: (e: Error) => setError(e.message),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (total === null || total <= 0) return setError("Enter the amount as a number, like 450 or 450.50.");
    if (chosen.length === 0) return setError("Pick at least one person to split with.");

    const participants = chosen.map((m) => {
      if (splitType === "EQUAL") return { userId: m.id };
      if (splitType === "PERCENT") return { userId: m.id, value: Number(values[m.id] || 0) };
      return { userId: m.id, value: parseMoney(values[m.id] ?? "") ?? 0 };
    });
    save.mutate({ description, amountCents: total, paidById, category, splitType, participants });
  }

  const remaining =
    splitType === "PERCENT" ? `${(100 - entered).toFixed(2)}% left to assign` : total !== null ? `${formatMoney(total - entered)} left to assign` : "";

  return (
    <form onSubmit={submit} className="space-y-4 rounded-lg border border-line bg-surface p-5">
      <div className="grid gap-4 sm:grid-cols-[2fr_1fr]">
        <label>
          <span className="mb-1 block text-sm font-medium">What was it for?</span>
          <input value={description} onChange={(e) => setDescription(e.target.value)} required maxLength={200} className="field" placeholder="Dinner at the beach shack" />
        </label>
        <label>
          <span className="mb-1 block text-sm font-medium">Amount</span>
          <input value={amount} onChange={(e) => setAmount(e.target.value)} required inputMode="decimal" className="field" placeholder="1200.00" />
        </label>
        <label>
          <span className="mb-1 block text-sm font-medium">Paid by</span>
          <select value={paidById} onChange={(e) => setPaidById(e.target.value)} className="field">
            {members.map((m) => <option key={m.id} value={m.id}>{m.id === meId ? "You" : m.name}</option>)}
          </select>
        </label>
        <label>
          <span className="mb-1 block text-sm font-medium">Category</span>
          <select value={category} onChange={(e) => setCategory(e.target.value)} className="field">
            {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
      </div>

      <fieldset>
        <legend className="mb-2 text-sm font-medium">How to split</legend>
        <div className="flex gap-2">
          {([["EQUAL", "Equally"], ["PERCENT", "By percentage"], ["EXACT", "Exact amounts"]] as const).map(([value, label]) => (
            <label key={value} className={`cursor-pointer rounded-md border px-3 py-1.5 text-sm ${splitType === value ? "border-brand bg-brand text-white" : "border-line bg-white"}`}>
              <input type="radio" name="splitType" value={value} checked={splitType === value} onChange={() => setSplitType(value)} className="sr-only" />
              {label}
            </label>
          ))}
        </div>
      </fieldset>

      <ul className="divide-y divide-line rounded-md border border-line">
        {members.map((m) => (
          <li key={m.id} className="flex items-center gap-3 px-3 py-2">
            <label className="flex flex-1 items-center gap-2">
              <input type="checkbox" checked={!!included[m.id]} onChange={(e) => setIncluded({ ...included, [m.id]: e.target.checked })} />
              <span>{m.id === meId ? "You" : m.name}</span>
            </label>
            {splitType !== "EQUAL" && included[m.id] && (
              <input
                aria-label={`${splitType === "PERCENT" ? "Percentage" : "Amount"} for ${m.name}`}
                value={values[m.id] ?? ""}
                onChange={(e) => setValues({ ...values, [m.id]: e.target.value })}
                inputMode="decimal"
                className="field w-28 text-right"
                placeholder={splitType === "PERCENT" ? "%" : "0.00"}
              />
            )}
          </li>
        ))}
      </ul>
      {splitType !== "EQUAL" && <p className="text-sm text-muted">{remaining}</p>}

      {error && <p role="alert" className="text-sm font-medium text-owe">{error}</p>}
      <div className="flex gap-3">
        <button className="btn-primary" disabled={save.isPending}>Add expense</button>
        <button type="button" className="btn-quiet" onClick={onDone}>Cancel</button>
      </div>
    </form>
  );
}
