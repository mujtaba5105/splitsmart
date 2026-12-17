"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { GoogleButton } from "@/components/GoogleButton";
import { useAuth } from "@/lib/auth";

function AuthForm() {
  const { user, loading, login, register, loginWithGoogle } = useAuth();
  const router = useRouter();
  const next = useSearchParams().get("next") ?? "/groups";
  const [mode, setMode] = useState<"login" | "register">("login");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!loading && user) router.replace(next);
  }, [loading, user, next, router]);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    try {
      if (mode === "login") await login(String(form.get("email")), String(form.get("password")));
      else await register(String(form.get("name")), String(form.get("email")), String(form.get("password")));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto grid min-h-screen max-w-5xl items-center gap-12 px-6 py-12 md:grid-cols-[1.1fr_1fr]">
      <section>
        <h1 className="text-5xl font-bold leading-[1.05] tracking-tight md:text-6xl">Split the bill. Skip the awkward maths.</h1>
        <p className="mt-6 max-w-md text-lg text-muted">
          Add what you spent, see who owes whom, and settle a whole group with the fewest payments possible.
        </p>
        <p className="mt-10 max-w-sm rounded-md border border-line bg-surface p-4 text-muted">
          Priya paid 4,500 for the villa, Arjun paid 1,200 for fuel, Meera paid for dinner. <span className="font-semibold text-ink">One payment from Meera to Priya</span> settles it all.
        </p>
      </section>

      <section className="rounded-lg border border-line bg-surface p-6 shadow-sm">
        <h2 className="text-2xl font-semibold">{mode === "login" ? "Sign in" : "Create your account"}</h2>
        <form onSubmit={submit} className="mt-5 space-y-4">
          {mode === "register" && (
            <label className="block">
              <span className="mb-1 block text-sm font-medium">Name</span>
              <input name="name" required maxLength={60} autoComplete="name" className="field" />
            </label>
          )}
          <label className="block">
            <span className="mb-1 block text-sm font-medium">Email</span>
            <input name="email" type="email" required autoComplete="email" className="field" />
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-medium">Password</span>
            <input name="password" type="password" required minLength={mode === "register" ? 8 : 1} autoComplete={mode === "login" ? "current-password" : "new-password"} className="field" />
            {mode === "register" && <span className="mt-1 block text-sm text-muted">At least 8 characters.</span>}
          </label>
          {error && <p role="alert" className="text-sm font-medium text-owe">{error}</p>}
          <button className="btn-primary w-full" disabled={busy}>{mode === "login" ? "Sign in" : "Create account"}</button>
        </form>

        <div className="mt-4">
          <GoogleButton onToken={(t) => loginWithGoogle(t).catch((err: Error) => setError(err.message))} />
        </div>

        <button className="mt-5 text-sm text-brand underline" onClick={() => { setMode(mode === "login" ? "register" : "login"); setError(""); }}>
          {mode === "login" ? "New here? Create an account" : "Already have an account? Sign in"}
        </button>
      </section>
    </main>
  );
}

export default function Home() {
  return (
    <Suspense>
      <AuthForm />
    </Suspense>
  );
}
