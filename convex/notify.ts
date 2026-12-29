import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalAction, internalMutation, internalQuery } from "./_generated/server";
import { sign } from "./lib/signing";
import { loanStatus } from "./schema";

const MAX_ATTEMPTS = 5;
const kind = v.union(v.literal("request_notification"), v.literal("overdue_reminder"));
const eventStatus = v.union(v.literal("pending"), v.literal("sent"), v.literal("failed"));

// Builds the smallest payload n8n needs to notify one person about one change.
// The only email included is the recipient's own; the other party is a first name.
// `status` is the change being announced, not the loan's current status: the loan
// may move on while an earlier notification is still being retried.
export const buildRequestEvent = internalQuery({
  args: { loanId: v.id("loans"), status: loanStatus },
  handler: async (ctx, { loanId, status }) => {
    const loan = await ctx.db.get(loanId);
    if (!loan) return null;
    const tool = await ctx.db.get(loan.toolId);
    const owner = await ctx.db.get(loan.ownerId);
    const borrower = await ctx.db.get(loan.borrowerId);
    if (!owner || !borrower) return null;

    // New/cancelled requests go to the lender; decisions and returns go to the borrower.
    const toOwner = status === "pending" || status === "cancelled";
    const recipient = toOwner ? owner : borrower;
    const counterpart = toOwner ? borrower : owner;

    return {
      key: `request:${loanId}:${status}`,
      payload: {
        event: "loan.status_changed",
        eventId: `request:${loanId}:${status}`,
        loanId,
        status,
        toolName: tool?.name ?? "a tool",
        startDate: loan.startDate,
        endDate: loan.endDate,
        recipientName: recipient.name,
        recipientEmail: recipient.email,
        counterpartName: counterpart.name,
      },
    };
  },
});

// Upsert keyed on the idempotency key: repeated deliveries never add rows.
export const recordEvent = internalMutation({
  args: {
    loanId: v.id("loans"),
    key: v.string(),
    kind,
    status: eventStatus,
    detail: v.optional(v.string()),
  },
  handler: async (ctx, { loanId, key, kind, status, detail }) => {
    const existing = await ctx.db
      .query("automationEvents")
      .withIndex("by_key", (q) => q.eq("key", key))
      .unique();
    if (existing) {
      // A success is final; a late retry or failure report must not overwrite it.
      if (existing.status === "sent") return { duplicate: true };
      await ctx.db.patch(existing._id, {
        status,
        detail,
        attempts: existing.attempts + 1,
        updatedAt: Date.now(),
      });
      return { duplicate: false };
    }
    await ctx.db.insert("automationEvents", {
      loanId,
      key,
      kind,
      status,
      detail,
      attempts: 1,
      updatedAt: Date.now(),
    });
    return { duplicate: false };
  },
});

export const sendRequestEvent = internalAction({
  args: { loanId: v.id("loans"), status: loanStatus, attempt: v.number() },
  handler: async (ctx, { loanId, status, attempt }) => {
    const url = process.env.N8N_REQUEST_WEBHOOK_URL;
    const event = await ctx.runQuery(internal.notify.buildRequestEvent, { loanId, status });
    if (!event) return;
    if (!url) {
      await ctx.runMutation(internal.notify.recordEvent, {
        loanId,
        key: event.key,
        kind: "request_notification",
        status: "failed",
        detail: "N8N_REQUEST_WEBHOOK_URL is not configured",
      });
      return;
    }

    const body = JSON.stringify(event.payload);
    const { timestamp, signature } = await sign(body);
    let error: string | null = null;
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-LendLoop-Timestamp": timestamp,
          "X-LendLoop-Signature": signature,
          "Idempotency-Key": event.key,
        },
        body,
      });
      if (!res.ok) error = `n8n responded ${res.status}`;
    } catch (e) {
      error = e instanceof Error ? e.message : "network error";
    }

    const retrying = error !== null && attempt < MAX_ATTEMPTS;
    await ctx.runMutation(internal.notify.recordEvent, {
      loanId,
      key: event.key,
      kind: "request_notification",
      status: error === null ? "sent" : retrying ? "pending" : "failed",
      detail: error ?? undefined,
    });
    if (retrying) {
      // Exponential backoff: 2s, 4s, 8s, 16s.
      await ctx.scheduler.runAfter(1000 * 2 ** attempt, internal.notify.sendRequestEvent, {
        loanId,
        status,
        attempt: attempt + 1,
      });
    }
  },
});
