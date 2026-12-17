"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { useAuth } from "@/lib/auth";

/** Wraps signed-in pages: redirects visitors to sign in and shows the top bar. */
export function AppShell({ children }: { children: ReactNode }) {
  const { user, loading, logout } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (!loading && !user) router.replace(`/?next=${encodeURIComponent(pathname)}`);
  }, [loading, user, router, pathname]);

  if (loading || !user) return <p className="p-8 text-muted">Loading…</p>;

  return (
    <>
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-6 py-3">
          <Link href="/groups" className="text-lg font-bold tracking-tight">SplitSmart</Link>
          <div className="flex items-center gap-4 text-sm">
            <span className="text-muted">{user.name}</span>
            <button className="btn-quiet" onClick={() => logout().then(() => router.replace("/"))}>Sign out</button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-4xl px-6 py-8">{children}</main>
    </>
  );
}
