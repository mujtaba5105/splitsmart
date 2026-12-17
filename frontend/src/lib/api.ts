export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export interface User {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
}

let accessToken: string | null = null;
export const getAccessToken = () => accessToken;
export const setAccessToken = (token: string | null) => {
  accessToken = token;
};

// Refresh tokens rotate, so two concurrent refreshes would look like token theft.
// Sharing one in-flight request keeps React strict-mode double effects safe.
let inflight: Promise<User | null> | null = null;
export function refreshSession(): Promise<User | null> {
  inflight ??= fetch("/api/auth/refresh", { method: "POST", credentials: "include" })
    .then(async (res) => {
      if (!res.ok) return null;
      const data = (await res.json()) as { accessToken: string; user: User };
      accessToken = data.accessToken;
      return data.user;
    })
    .catch(() => null)
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

async function send(path: string, init: RequestInit): Promise<Response> {
  const headers = new Headers(init.headers);
  if (accessToken) headers.set("Authorization", `Bearer ${accessToken}`);
  return fetch(path, { ...init, headers, credentials: "include" });
}

export async function api<T>(path: string, options: { method?: string; body?: unknown; form?: FormData } = {}): Promise<T> {
  const init: RequestInit = { method: options.method ?? (options.body || options.form ? "POST" : "GET") };
  if (options.form) init.body = options.form;
  else if (options.body !== undefined) {
    init.body = JSON.stringify(options.body);
    init.headers = { "Content-Type": "application/json" };
  }

  let res = await send(path, init);
  if (res.status === 401 && !path.startsWith("/api/auth/") && (await refreshSession())) res = await send(path, init);

  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new ApiError(res.status, data.error ?? "Something went wrong. Try again.");
  }
  return res.status === 204 ? (undefined as T) : ((await res.json()) as T);
}

export async function downloadCsv(groupId: string) {
  const res = await send(`/api/groups/${groupId}/expenses/export.csv`, {});
  if (!res.ok) throw new ApiError(res.status, "Could not export expenses");
  const url = URL.createObjectURL(await res.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = "splitsmart-expenses.csv";
  link.click();
  URL.revokeObjectURL(url);
}

export interface Member { id: string; name: string; avatarUrl: string | null }
export interface GroupDetail { id: string; name: string; inviteCode: string; members: Member[] }
export interface Expense {
  id: string; description: string; amountCents: number; category: string; splitType: "EQUAL" | "PERCENT" | "EXACT";
  receiptUrl: string | null; createdAt: string; paidBy: { id: string; name: string };
  splits: { userId: string; shareCents: number }[];
}
export interface Balances {
  balances: { userId: string; name: string; netCents: number }[];
  transfers: { from: string; to: string; amountCents: number }[];
}
export interface Settlement { id: string; amountCents: number; createdAt: string; from: { id: string; name: string }; to: { id: string; name: string } }
export interface Stats {
  totalCents: number;
  byCategory: { category: string; totalCents: number }[];
  byMonth: { month: string; totalCents: number }[];
}
