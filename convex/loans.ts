import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { requireAdmin, requireUser } from "./lib/auth";
import { isIsoDate, rangesOverlap, todayUtc } from "./lib/dates";

const MAX_LOAN_DAYS = 30;

async function notify(ctx: MutationCtx, loanId: Id<"loans">, status: Doc<"loans">["status"]) {
  // Fire-and-forget: the webhook runs in an action with its own retries, so a
  // slow or down n8n never blocks or rolls back the user's action.
  await ctx.scheduler.runAfter(0, internal.notify.sendRequestEvent, { loanId, status, attempt: 1 });
}

// Does an approved loan block these dates? An overdue tool is still with the
// borrower, so it stays booked through today even though its end date passed.
function blocks(loan: Doc<"loans">, startDate: string, endDate: string) {
  const today = todayUtc();
  const bookedUntil = loan.endDate < today ? today : loan.endDate;
  return (
    loan.status === "approved" && rangesOverlap(startDate, endDate, loan.startDate, bookedUntil)
  );
}

export const request = mutation({
  args: { toolId: v.id("tools"), startDate: v.string(), endDate: v.string() },
  handler: async (ctx, { toolId, startDate, endDate }) => {
    const me = await requireUser(ctx);
    const tool = await ctx.db.get(toolId);
    if (!tool) throw new ConvexError("Tool not found");
    if (tool.ownerId === me._id) throw new ConvexError("You can't borrow your own tool");

    if (!isIsoDate(startDate) || !isIsoDate(endDate)) throw new ConvexError("Invalid dates");
    if (startDate < todayUtc()) throw new ConvexError("Start date can't be in the past");
    if (endDate < startDate) throw new ConvexError("End date must be on or after start date");
    const days = (Date.parse(endDate) - Date.parse(startDate)) / 86_400_000 + 1;
    if (days > MAX_LOAN_DAYS) throw new ConvexError(`Loans are limited to ${MAX_LOAN_DAYS} days`);

    const existing = await ctx.db
      .query("loans")
      .withIndex("by_tool", (q) => q.eq("toolId", toolId))
      .collect();
    if (existing.some((l) => blocks(l, startDate, endDate))) {
      throw new ConvexError("The tool is already booked for those dates");
    }
    if (existing.some((l) => l.status === "pending" && l.borrowerId === me._id)) {
      throw new ConvexError("You already have a pending request for this tool");
    }

    const loanId = await ctx.db.insert("loans", {
      toolId,
      ownerId: tool.ownerId,
      borrowerId: me._id,
      startDate,
      endDate,
      status: "pending",
    });
    await notify(ctx, loanId, "pending");
    return loanId;
  },
});

// Owner decides on a pending request.
export const respond = mutation({
  args: { loanId: v.id("loans"), decision: v.union(v.literal("approved"), v.literal("declined")) },
  handler: async (ctx, { loanId, decision }) => {
    const me = await requireUser(ctx);
    const loan = await ctx.db.get(loanId);
    if (!loan) throw new ConvexError("Request not found");
    if (loan.ownerId !== me._id) throw new ConvexError("Only the tool's owner can respond");
    if (loan.status !== "pending") throw new ConvexError("This request was already handled");

    if (decision === "approved") {
      if (loan.endDate < todayUtc()) {
        throw new ConvexError("These dates have already passed. Decline this request instead.");
      }
      const others = await ctx.db
        .query("loans")
        .withIndex("by_tool", (q) => q.eq("toolId", loan.toolId))
        .collect();
      const clash = others.some(
        (l) => l._id !== loanId && blocks(l, loan.startDate, loan.endDate),
      );
      if (clash) throw new ConvexError("Those dates overlap with another approved loan");
    }

    await ctx.db.patch(loanId, { status: decision });
    await notify(ctx, loanId, decision);
  },
});

export const markReturned = mutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, { loanId }) => {
    const me = await requireUser(ctx);
    const loan = await ctx.db.get(loanId);
    if (!loan) throw new ConvexError("Loan not found");
    // The lender confirms the tool came back; borrowers can't self-certify.
    if (loan.ownerId !== me._id) throw new ConvexError("Only the tool's owner can mark it returned");
    if (loan.status !== "approved") throw new ConvexError("Only active loans can be returned");
    await ctx.db.patch(loanId, { status: "returned", returnedAt: Date.now() });
    await notify(ctx, loanId, "returned");
  },
});

export const cancel = mutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, { loanId }) => {
    const me = await requireUser(ctx);
    const loan = await ctx.db.get(loanId);
    if (!loan) throw new ConvexError("Request not found");
    if (loan.borrowerId !== me._id) throw new ConvexError("You can only cancel your own requests");
    if (loan.status !== "pending") throw new ConvexError("Only pending requests can be cancelled");
    await ctx.db.patch(loanId, { status: "cancelled" });
    await notify(ctx, loanId, "cancelled");
  },
});

async function present(ctx: QueryCtx, loan: Doc<"loans">) {
  const [tool, owner, borrower, events] = await Promise.all([
    ctx.db.get(loan.toolId),
    ctx.db.get(loan.ownerId),
    ctx.db.get(loan.borrowerId),
    ctx.db
      .query("automationEvents")
      .withIndex("by_loan", (q) => q.eq("loanId", loan._id))
      .order("desc")
      .take(3),
  ]);
  return {
    _id: loan._id,
    toolName: tool?.name ?? "(removed tool)",
    ownerName: owner?.name ?? "Neighbor",
    borrowerName: borrower?.name ?? "Neighbor",
    startDate: loan.startDate,
    endDate: loan.endDate,
    status: loan.status,
    overdue: loan.status === "approved" && loan.endDate < todayUtc(),
    activity: events.map((e) => ({
      kind: e.kind,
      status: e.status,
      at: e.updatedAt,
    })),
  };
}

export const myRequests = query({
  args: {},
  handler: async (ctx) => {
    const me = await requireUser(ctx);
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", me._id))
      .order("desc")
      .collect();
    return await Promise.all(loans.map((l) => present(ctx, l)));
  },
});

export const incoming = query({
  args: {},
  handler: async (ctx) => {
    const me = await requireUser(ctx);
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_owner", (q) => q.eq("ownerId", me._id))
      .order("desc")
      .collect();
    return await Promise.all(loans.map((l) => present(ctx, l)));
  },
});

export const all = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const loans = await ctx.db.query("loans").order("desc").take(200);
    return await Promise.all(loans.map((l) => present(ctx, l)));
  },
});
