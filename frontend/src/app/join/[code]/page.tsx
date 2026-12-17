"use client";

import { use, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { api } from "@/lib/api";

function Join({ code }: { code: string }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    api<{ group: { id: string } }>("/api/groups/join", { body: { inviteCode: code } })
      .then(({ group }) => router.replace(`/groups/${group.id}`))
      .catch((e: Error) => setError(e.message));
  }, [code, router]);

  return error ? <p role="alert" className="text-owe">{error}</p> : <p className="text-muted">Joining the group…</p>;
}

export default function JoinPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = use(params);
  return <AppShell><Join code={code} /></AppShell>;
}
