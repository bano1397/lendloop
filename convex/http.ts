import { httpRouter } from "convex/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { httpAction } from "./_generated/server";
import { verify } from "./lib/signing";

// Endpoints called by n8n. Every request must carry a fresh HMAC signature:
//   POST: signature over `${timestamp}.${rawBody}`
//   GET:  signature over `${timestamp}.GET ${path}` (binds it to one endpoint)

const http = httpRouter();

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

async function authorized(req: Request, signed: string) {
  return verify(
    signed,
    req.headers.get("X-LendLoop-Timestamp"),
    req.headers.get("X-LendLoop-Signature"),
  );
}

http.route({
  path: "/n8n/overdue-loans",
  method: "GET",
  handler: httpAction(async (ctx, req) => {
    if (!(await authorized(req, "GET /n8n/overdue-loans"))) {
      return json({ error: "invalid signature" }, 401);
    }
    const loans = await ctx.runQuery(internal.reminders.overdueLoans, {});
    return json({ loans });
  }),
});

http.route({
  path: "/n8n/reminder-status",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const raw = await req.text();
    if (!(await authorized(req, raw))) return json({ error: "invalid signature" }, 401);

    let body: { loanId?: unknown; idempotencyKey?: unknown; status?: unknown; detail?: unknown };
    try {
      body = JSON.parse(raw);
    } catch {
      return json({ error: "invalid JSON" }, 400);
    }
    const { loanId, idempotencyKey, status, detail } = body;
    if (
      typeof loanId !== "string" ||
      typeof idempotencyKey !== "string" ||
      !idempotencyKey.startsWith(`overdue:${loanId}:`) ||
      (status !== "sent" && status !== "failed")
    ) {
      return json({ error: "invalid payload" }, 400);
    }
    if (!(await ctx.runQuery(internal.reminders.loanExists, { loanId }))) {
      return json({ error: "unknown loan" }, 404);
    }

    const result = await ctx.runMutation(internal.notify.recordEvent, {
      loanId: loanId as Id<"loans">,
      key: idempotencyKey,
      kind: "overdue_reminder",
      status,
      detail: typeof detail === "string" ? detail.slice(0, 300) : undefined,
    });
    // 200 for duplicates too, so n8n retries settle instead of erroring.
    return json({ ok: true, ...result });
  }),
});

export default http;
