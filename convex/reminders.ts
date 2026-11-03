import { v } from "convex/values";
import { internalQuery } from "./_generated/server";
import { todayUtc } from "./lib/dates";

export function reminderKey(loanId: string, day: string) {
  return `overdue:${loanId}:${day}`;
}

// Approved loans past their end date that have not been reminded today.
// Excluding already-reminded loans means a re-run of the workflow on the same
// day sends nothing twice.
export const overdueLoans = internalQuery({
  args: {},
  handler: async (ctx) => {
    const today = todayUtc();
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_status_end", (q) => q.eq("status", "approved").lt("endDate", today))
      .take(200);

    const result = [];
    for (const loan of loans) {
      const key = reminderKey(loan._id, today);
      const done = await ctx.db
        .query("automationEvents")
        .withIndex("by_key", (q) => q.eq("key", key))
        .unique();
      if (done?.status === "sent") continue;

      const [tool, borrower] = await Promise.all([
        ctx.db.get(loan.toolId),
        ctx.db.get(loan.borrowerId),
      ]);
      if (!borrower) continue;
      result.push({
        loanId: loan._id,
        idempotencyKey: key,
        toolName: tool?.name ?? "a tool",
        endDate: loan.endDate,
        borrowerName: borrower.name,
        borrowerEmail: borrower.email,
      });
    }
    return result;
  },
});

export const loanExists = internalQuery({
  args: { loanId: v.string() },
  handler: async (ctx, { loanId }) => {
    const id = ctx.db.normalizeId("loans", loanId);
    return id ? (await ctx.db.get(id)) !== null : false;
  },
});
