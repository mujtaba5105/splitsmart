"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { api } from "@/lib/api";

function Groups() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const { data, isLoading } = useQuery({ queryKey: ["groups"], queryFn: () => api<{ groups: { id: string; name: string; memberCount: number; expenseCount: number }[] }>("/api/groups") });

  const create = useMutation({
    mutationFn: (groupName: string) => api<{ group: { id: string } }>("/api/groups", { body: { name: groupName } }),
    onSuccess: ({ group }) => {
      queryClient.invalidateQueries({ queryKey: ["groups"] });
      router.push(`/groups/${group.id}`);
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (name.trim()) create.mutate(name.trim());
  };

  return (
    <>
      <h1 className="text-3xl font-bold tracking-tight">Your groups</h1>

      <form onSubmit={submit} className="mt-6 flex gap-3">
        <label className="flex-1">
          <span className="sr-only">Group name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name a new group, like Goa trip" maxLength={60} className="field" />
        </label>
        <button className="btn-primary" disabled={create.isPending}>Create group</button>
      </form>
      {create.error && <p role="alert" className="mt-2 text-sm text-owe">{create.error.message}</p>}

      <ul className="mt-8 divide-y divide-line rounded-lg border border-line bg-surface">
        {isLoading && <li className="p-4 text-muted">Loading groups…</li>}
        {data?.groups.length === 0 && <li className="p-4 text-muted">No groups yet. Create one above, then share its invite link with your friends.</li>}
        {data?.groups.map((g) => (
          <li key={g.id}>
            <Link href={`/groups/${g.id}`} className="flex items-center justify-between p-4 hover:bg-white">
              <span className="font-semibold">{g.name}</span>
              <span className="text-sm text-muted">{g.memberCount} {g.memberCount === 1 ? "member" : "members"}, {g.expenseCount} {g.expenseCount === 1 ? "expense" : "expenses"}</span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

export default function GroupsPage() {
  return <AppShell><Groups /></AppShell>;
}
