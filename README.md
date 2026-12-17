# SplitSmart

A real-time expense-sharing app for groups. Add what you spent, see who owes whom, and settle the whole group with the fewest payments possible.

![CI](https://github.com/mujtaba5105/splitsmart/actions/workflows/ci.yml/badge.svg)

<!-- Add a screenshot or a 60-second demo GIF here, plus your live demo link:
     **Live demo:** https://your-deployment-url -->

## Features

- **Accounts:** email and password sign-up, optional Google sign-in, short-lived JWT access tokens with rotating refresh tokens in an httpOnly cookie
- **Groups:** create a group, invite friends with a link
- **Expenses:** equal, percentage, or exact-amount splits, with categories and receipt uploads (JPG, PNG, WebP, PDF)
- **Debt simplification:** settles a group with the minimum number of payments (see below)
- **Real time:** when anyone adds an expense or records a payment, everyone viewing the group sees it immediately
- **Settle up:** record payments, with a history of who paid whom
- **Insights:** spending by category and by month, plus CSV export

## Architecture

```mermaid
flowchart LR
  Browser["Browser (Next.js + React Query)"] -- "HTTPS /api (proxied)" --> Next["Next.js server"]
  Next -- rewrite --> API["Express API"]
  Browser -- "WebSocket (Socket.io)" --> API
  API --> PG[("PostgreSQL via Prisma")]
  API -. "cache balances (60s)" .-> Redis[("Redis")]
  API -- "emit group:updated" --> Browser
```

- `frontend/`: Next.js 15 (App Router), TypeScript, Tailwind CSS v4, TanStack Query, Socket.io client
- `backend/`: Express, TypeScript, Prisma 7 on PostgreSQL, Redis, Socket.io, Zod validation
- The browser talks to one origin: Next.js proxies `/api` to the backend, so the refresh cookie needs no cross-site settings. Only the WebSocket connects to the API directly.

## Design decisions worth reading

**Money is integer cents.** Floats cannot represent most decimal amounts. Every split function returns shares that sum to *exactly* the expense total (the leftover cents are handed out deterministically), and a randomised test checks this over hundreds of cases.

**Debt simplification.** Each person has a net balance (positive means they are owed). Settling everyone naively takes up to n-1 payments, but if the group contains disjoint subsets whose balances sum to zero, each subset can be settled on its own, saving one payment per extra subset. So the true minimum is `people - (largest number of disjoint zero-sum subsets)`. Finding that is NP-hard in general, so for groups of up to 16 people with a non-zero balance the code finds it exactly with a bitmask DP (`O(2^n * n)`), then settles each subset with a greedy pass. Larger groups fall back to a single greedy pass, which still never needs more than n-1 payments. See `backend/src/lib/simplify.ts` and its tests, including a case where plain greedy needs 4 payments and this needs 3.

**Refresh-token rotation with reuse detection.** Refresh tokens are random strings stored only as SHA-256 hashes. Each use rotates the token. Presenting an already-used token revokes every session for that user, since it suggests the token was stolen. The frontend shares a single in-flight refresh request so React strict mode cannot trigger a false positive.

**Redis is an optimisation, not a dependency.** Balances are cached per group for 60 seconds and invalidated on every write. If Redis is down or not configured, the API reads from Postgres and carries on.

**Soft-deleted expenses.** Deleting an expense sets `deletedAt` so history survives; balances and exports ignore deleted rows.

**Authorization returns 404, not 403,** for groups you do not belong to, so group ids cannot be probed. Sockets can only join rooms for groups they are members of.

**CSV export neutralises formulas.** Cells starting with `=`, `+`, `-` or `@` are prefixed so spreadsheet apps do not execute them.

## Run it

### With Docker

```bash
docker compose up --build
```

Open http://localhost:3000. Set `JWT_SECRET` (and optionally `GOOGLE_CLIENT_ID`) in your shell or a `.env` file first for anything beyond local use.

### Without Docker

You need Node 22, PostgreSQL 16 and (optionally) Redis.

```bash
# backend
cd backend
cp .env.example .env          # edit DATABASE_URL etc.
npm install
npx prisma migrate deploy
npm run dev                    # http://localhost:4000

# frontend (second terminal)
cd frontend
cp .env.example .env.local
npm install
npm run dev                    # http://localhost:3000
```

### Google sign-in (optional)

Create an OAuth client ID (type "Web application") in Google Cloud Console, add `http://localhost:3000` as an authorized JavaScript origin, then set `GOOGLE_CLIENT_ID` for the backend and `NEXT_PUBLIC_GOOGLE_CLIENT_ID` for the frontend. Without these the Google button is simply hidden.

## Tests

```bash
cd backend
npm test                       # needs DATABASE_URL pointing at a migrated, empty-ish database
npm test -- --coverage
```

- Unit tests: split calculation, balances and debt simplification (including randomised property checks)
- API tests (Supertest, real Postgres): auth and refresh rotation, group access control, expense validation, balances, settling up, stats, CSV
- Realtime tests (Socket.io client): token rejection, live updates reaching members, non-members blocked from rooms
- Browser test (Playwright, `frontend/e2e`): `docker compose up -d`, then `cd frontend && npx playwright install chromium && npm run e2e`

CI (`.github/workflows/ci.yml`) runs migrations, typecheck and tests against Postgres and Redis service containers, builds the frontend, and builds the Docker images.

## API

All routes except auth need `Authorization: Bearer <accessToken>`.

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/api/auth/register`, `/login`, `/google` | Sign up or in |
| POST | `/api/auth/refresh`, `/logout` | Rotate or revoke the session |
| GET | `/api/auth/me` | Current user |
| GET, POST | `/api/groups` | List or create groups |
| POST | `/api/groups/join` | Join with an invite code |
| GET | `/api/groups/:id` | Group and members |
| GET | `/api/groups/:id/balances` | Net balances and the simplified payment plan |
| GET | `/api/groups/:id/stats` | Totals by category and month |
| GET, POST | `/api/groups/:id/expenses` | List or add expenses |
| DELETE | `/api/groups/:id/expenses/:expenseId` | Delete (payer only) |
| POST | `/api/groups/:id/expenses/:expenseId/receipt` | Upload a receipt (multipart, field `receipt`) |
| GET | `/api/groups/:id/expenses/export.csv` | CSV export |
| GET, POST | `/api/groups/:id/settlements` | Payment history, record a payment |

WebSocket: connect with `{ auth: { token } }`, emit `group:join` with a group id, and listen for `group:updated`.

## Deploying

Any host that runs Docker works (Render, Railway, Fly.io, a VPS). You need a Postgres database, optionally Redis, the backend with `DATABASE_URL`, `REDIS_URL`, `JWT_SECRET` and `CLIENT_ORIGIN`, and the frontend built with `BACKEND_URL` and `NEXT_PUBLIC_API_URL` pointing at the backend. The backend applies migrations on start. Receipts are written to local disk (`UPLOAD_DIR`), so mount a persistent volume or swap in S3 in `backend/src/routes/expenses.ts`.

## Known limitations

- Invites are links only; there is no email delivery
- Receipts use local disk storage and are served from guessable-resistant but public URLs
- Everyone in a group shares one currency (set by `NEXT_PUBLIC_CURRENCY`)
- Rate limiting on auth routes uses an in-memory store, so it is per-instance

## License

MIT
