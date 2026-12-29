# LendLoop

**Borrow what you need. Lend what you don't.**

A neighborhood tool-lending board. Neighbors list tools, request to borrow them for a date range, and the lender approves, declines and marks them returned. n8n sends notifications on every request change and a daily reminder for overdue loans.

**Stack:** Next.js 15 (App Router) · TypeScript · Clerk · Convex · n8n (Docker) · Tailwind CSS

---

## Contents

- [Features](#features)
- [Architecture](#architecture)
- [Local setup](#local-setup)
- [Environment variables](#environment-variables)
- [Roles and access control](#roles-and-access-control)
- [n8n integration](#n8n-integration)
- [Security and data minimization](#security-and-data-minimization)
- [How I tested it](#how-i-tested-it)
- [What I would change for production](#what-i-would-change-for-production)

## Features

| Area | What you can do |
|---|---|
| Public page | Tagline, read-only list of tools (**name and category only**, no owner data), "Sign in to lend or borrow" (Clerk) |
| Browse | All tools with availability status (available / on loan), filter by category, request a date range |
| My listings | Create, edit and delete your own tools (name, category, condition, description) |
| My requests | Your borrow requests, with status, overdue badge and cancel for pending ones |
| Incoming requests | Approve / decline requests for your tools, mark loans returned |
| Admin | Remove any listing, view all loans, mark a member as **Trusted Lender** |
| Automation activity (bonus) | Each loan shows its latest automation events, e.g. "Reminder sent 2 days ago" |

## Architecture

```
┌──────────────┐   Clerk JWT    ┌──────────────────────────────┐
│  Next.js UI  │ ─────────────► │ Convex                       │
│  (Clerk)     │ ◄── reactive ─ │  queries / mutations         │
└──────────────┘    queries     │  (all RBAC enforced here)    │
                                │                              │
                                │  notify.sendRequestEvent ────┼──► n8n Webhook ──► notify user
                                │  (action, HMAC-signed,       │    "Request notification"
                                │   retries with backoff)      │
                                │                              │
                                │  HTTP actions  ◄─────────────┼─── n8n Schedule (daily)
                                │   GET  /n8n/overdue-loans    │    "Overdue reminders"
                                │   POST /n8n/reminder-status  │    (HMAC-signed both ways)
                                └──────────────────────────────┘
                                                                  n8n "Error handler" workflow
                                                                  catches any failed run
```

| Path | Purpose |
|---|---|
| `convex/schema.ts` | Tables: `users`, `tools`, `loans`, `automationEvents` (idempotent audit log) |
| `convex/lib/auth.ts` | `requireUser` / `requireAdmin`, the single place access is decided |
| `convex/lib/signing.ts` | HMAC-SHA256 sign/verify with timestamp replay protection |
| `convex/tools.ts`, `convex/loans.ts`, `convex/users.ts` | App logic and per-function authorization |
| `convex/notify.ts` | Builds the minimal webhook payload, sends it signed, retries, records the outcome |
| `convex/http.ts`, `convex/reminders.ts` | Signed endpoints n8n calls |
| `convex/seed.ts` | Demo data (`npx convex run seed:demo`) |
| `src/components/*` | UI: browse, listings, loans, admin |
| `n8n/workflows/*.json` | Exported workflows (no secrets inside) |
| `docker-compose.yml` | Self-hosted n8n |

**Data model notes**

- A *borrow request* and a *loan* are the same `loans` row; status moves `pending → approved → returned`, or `pending → declined / cancelled`.
- Approving checks for date overlap with other approved loans, inside the same transaction, so two overlapping loans cannot both be approved.
- Dates are `YYYY-MM-DD` strings compared as UTC days, so they are easy to read and sort.

## Local setup

**Prerequisites:** Node 20+, Docker, a free [Clerk](https://clerk.com) account.

```bash
git clone <this repo> && cd lendloop
npm install
```

### 1. Convex

```bash
npx convex dev            # creates a deployment and writes .env.local; keep it running
```

You can log in to Convex Cloud, or choose a local deployment. The local backend runs at `127.0.0.1:3210` (client) and `127.0.0.1:3211` (HTTP actions).

### 2. Clerk

1. Create an application in the Clerk dashboard.
2. Copy `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY` into `.env.local`.
3. Go to **Configure → JWT templates → New → Convex** and keep the name `convex`. Copy its **Issuer** URL.

### 3. Secrets and Convex environment

```bash
SECRET=$(openssl rand -hex 32)
npx convex env set CLERK_JWT_ISSUER_DOMAIN https://<your-app>.clerk.accounts.dev
npx convex env set ADMIN_EMAILS you@example.com
npx convex env set N8N_WEBHOOK_SECRET "$SECRET"
npx convex env set N8N_REQUEST_WEBHOOK_URL http://127.0.0.1:5678/webhook/lendloop/request-event

cp n8n/.env.example n8n/.env
sed -i '' "s/^LENDLOOP_WEBHOOK_SECRET=.*/LENDLOOP_WEBHOOK_SECRET=$SECRET/" n8n/.env   # macOS sed
```

### 4. n8n

```bash
docker compose up -d
docker compose exec n8n n8n import:workflow --separate --input=/workflows
docker compose exec n8n n8n publish:workflow --id=llRequestNotify1
docker compose exec n8n n8n publish:workflow --id=llOverdueRemind1
docker compose restart n8n
```

Open http://localhost:5678 and create the owner account. The workflows are already wired to the **LendLoop – Error handler** workflow (`settings.errorWorkflow`).

### 5. Run the app

```bash
npm run dev               # http://localhost:3000
npx convex run seed:demo  # optional demo tools, one overdue loan and one pending request
```

To trigger the reminder workflow without waiting for 09:00 UTC, open **LendLoop – Overdue reminders** in n8n and click **Execute workflow**. Notifications are mock "sends" written to the n8n log: `docker compose logs -f n8n | grep LendLoop`.

## Environment variables

| Variable | Where | Purpose |
|---|---|---|
| `NEXT_PUBLIC_CONVEX_URL` | `.env.local` | Convex client URL (written by `convex dev`) |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` | `.env.local` | Clerk |
| `CLERK_JWT_ISSUER_DOMAIN` | Convex env | Issuer of the Clerk `convex` JWT template |
| `ADMIN_EMAILS` | Convex env | Comma-separated emails that get the `admin` role |
| `N8N_WEBHOOK_SECRET` | Convex env | HMAC secret shared with n8n (32+ chars) |
| `N8N_REQUEST_WEBHOOK_URL` | Convex env | n8n webhook URL for request notifications |
| `LENDLOOP_WEBHOOK_SECRET` | `n8n/.env` | Same value as `N8N_WEBHOOK_SECRET` |
| `LENDLOOP_CONVEX_SITE_URL` | `n8n/.env` | Convex HTTP actions URL as seen from the n8n container |

`.env.local` and `n8n/.env` are git-ignored. `.env.example` and `n8n/.env.example` document them.

## Roles and access control

Two roles: `admin` and `user`. **Every rule is enforced inside Convex functions.** The UI only hides buttons for convenience.

| Action | user | admin |
|---|---|---|
| Create a listing | ✓ | ✓ |
| Edit a listing | own only | own only (admins moderate by removing, not rewriting) |
| Delete a listing | own only | any |
| Request to borrow | not own tools | not own tools |
| Approve / decline / mark returned | own tools only | own tools only |
| Cancel a request | own pending requests | own pending requests |
| View all loans, set Trusted Lender, list members | ✗ | ✓ |

**How the rules are enforced:**

- **Server-side checks.** Every mutation starts with `requireUser` or `requireAdmin` (`convex/lib/auth.ts`). It then checks ownership against the database record, never against an ID the client sends.
- **Roles come from configuration.** The role is set on the server from `ADMIN_EMAILS` each time the user signs in. A client cannot ask to become admin.
- **The lender confirms returns.** Only the lender can mark a loan returned, so a borrower cannot clear their own overdue loan.
- **Input validation.** Lengths, date formats, no past start dates, loans of at most 30 days, and no borrowing your own tool.

## n8n integration

### Workflow 1: Request notification

`Webhook → Verify HMAC signature → Signature valid? → Send notification (mock) → Respond 200`. An invalid signature gets `Respond 401`.

1. **Trigger.** Every request change (created, approved, declined, cancelled, returned) schedules `notify.sendRequestEvent`. The mutation succeeds immediately; the webhook runs separately, so a slow or offline n8n never blocks or rolls back the user's action.
2. **Payload.** It carries only what the message needs: the recipient's name and email, the other person's *first name*, the tool name, the dates and the status.
3. **Delivery.** The payload is HMAC-signed and sent. If the call fails, Convex retries with exponential backoff: 5 attempts (2 s, 4 s, 8 s, 16 s). After the last attempt the event is marked `failed`, so it is visible in the loan's activity.
4. **Verification in n8n.** n8n checks the signature over the **raw** request body (Webhook "Raw Body" option), uses a constant-time comparison, and rejects timestamps older than 5 minutes.

### Workflow 2: Overdue reminders

`Schedule (daily 09:00 UTC) → Sign fetch request → GET /n8n/overdue-loans → one item per loan → Send reminder (mock) → Sign write-back → POST /n8n/reminder-status`

1. **Fetch.** Convex returns approved loans past their end date. Each loan comes with an idempotency key `overdue:<loanId>:<YYYY-MM-DD>`.
2. **Send.** One reminder is sent per overdue loan. If one reminder fails, it is recorded as `failed` and the run continues for the other borrowers.
3. **Write back.** n8n reports each result to Convex, which upserts on the idempotency key:
   - Retrying the same write-back returns `{duplicate: true}` and changes nothing.
   - Loans already reminded today are excluded from the fetch, so re-running the workflow the same day sends nothing twice.
   - A later failure report can never overwrite a recorded success.
4. **Retries.** Both HTTP nodes retry 3 times, 3 s apart.

### Workflow 3: Error handler

An Error Trigger that logs the failed workflow, the node, the error message and the execution link, as `[LendLoop automation FAILED]`. Both workflows point to it. Failed executions are also kept in n8n's execution list (`saveDataErrorExecution: all`).

### Signing scheme (both directions)

```
X-LendLoop-Timestamp: <unix ms>
X-LendLoop-Signature: hex(HMAC_SHA256(secret, "<timestamp>.<raw body>"))
# GET requests sign "<timestamp>.GET <path>" instead, so a signature is tied to one endpoint
```

**Secrets.** The secret lives only in the Convex environment and in `n8n/.env`. Workflows read it at runtime with `$env.LENDLOOP_WEBHOOK_SECRET`, and the exported JSON contains no secrets, only references to that environment variable.

## Security and data minimization

- **Least data on the public page.** Signed-out visitors see only tool names and categories. The query returns only those fields, so nothing extra is fetched and then hidden in the UI.
- **Least data between neighbors.** Users see the other party's first name only, never their email. Emails are visible only to admins (members list) and to n8n (only the recipient's own email, used to notify them).
- **Least data to n8n.** Webhooks never include descriptions, other users' emails or internal user IDs.
- **Server-side authorization.** All checks run in Convex functions. Internal functions (`internalQuery`, `internalMutation`, `internalAction`) cannot be called from the browser, including the seed.
- **Signed and fresh integration calls.** HMAC signatures in both directions, constant-time comparison, a 5-minute replay window, and GET signatures bound to their path.
- **Secrets out of code.** Secrets are stored in environment variables, `.env*` files are git-ignored, and the exported workflows contain no secrets.
- **Safe retries.** Idempotency keys stop retries from creating duplicate reminders or records.
- **No silent failures.** Convex records every failed delivery on the loan, and n8n routes failed runs to the error workflow.
- **n8n kept local.** The container is published on `127.0.0.1` only, with telemetry off.

## How I tested it

I tested the integration against a local Convex backend (`npx convex dev`, anonymous local mode) with seed data:

| Check | Result |
|---|---|
| `GET /n8n/overdue-loans` with a valid signature | Returns 1 overdue loan with minimal fields |
| Same request with a bad signature | `401 invalid signature` |
| Reminder write-back sent twice | `duplicate: false`, then `duplicate: true`; one record |
| Overdue fetch after a reminder | Empty list, so the same day never gets a second reminder |
| `notify.sendRequestEvent` → the workflow's own verify + notify code | Owner notified, event recorded `sent` |
| Same call with n8n down | 5 attempts with backoff, then recorded `failed` with the error |
| Overdue workflow's own Code nodes run in order against Convex | 1 reminder sent and written back; a second run sends 0 |
| Signed-in screens in the browser (Clerk): add, edit, delete, request, cancel, approve, decline, return, admin | All work, also at phone width |
| 12 calls by the wrong user or with bad dates (e.g. approve your own request, read the member list) | All refused by the server |
| A loan changes while its first notification is still being retried (stand-in for n8n that fails 3 times) | Both notifications delivered and recorded `sent` |
| Approve a request whose dates have passed; lend an overdue tool to someone else | Both refused |

I imported both workflows into n8n 2.46.4 and published them. `tsc`, ESLint and `next build` all pass.

## What I would change for production

- **Real notifications.** Replace the mock Code nodes with Email (SMTP or Resend) or Slack nodes using n8n credentials. Add per-user notification preferences and an unsubscribe link.
- **Secret management.** Move secrets to n8n **external secrets** (Vault or AWS Secrets Manager) and rotate the HMAC secret on a schedule. Accept two secrets during rotation.
- **Admin management.** Manage admins with Clerk Organizations or roles plus an audit log of admin actions, instead of an email list.
- **Hosted n8n.** Use n8n Cloud or a hardened host with Postgres, queue mode and HTTPS. Restrict who can call its webhook (IP allowlist or a private network to Convex).
- **Monitoring.** Send the error workflow to Slack or on-call. Add Sentry to the app and Convex log streams to Datadog, with an alert when `automationEvents` show `failed`.
- **Abuse protection.** Rate-limit borrow requests per user. Add pagination and search indexes for larger neighborhoods.
- **Time zones.** Store each user's time zone and send reminders at 9am local time instead of UTC.
- **Tests and CI.** Add `convex-test` unit tests for the access rules and the date-overlap logic, Playwright end-to-end tests for the main flows, and CI that also validates the workflow JSON contains no secrets.
