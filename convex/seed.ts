import { internalMutation } from "./_generated/server";
import { todayUtc } from "./lib/dates";

// Demo data for local development: `npx convex run seed:demo`.
// Internal only, so it cannot be called from the browser.
export const demo = internalMutation({
  args: {},
  handler: async (ctx) => {
    if (await ctx.db.query("tools").first()) return "already seeded";

    const day = (offset: number) => todayUtc(Date.now() + offset * 86_400_000);
    const sara = await ctx.db.insert("users", {
      tokenIdentifier: "demo|sara",
      name: "Sara",
      email: "sara@example.com",
      role: "user",
      trustedLender: true,
    });
    const ali = await ctx.db.insert("users", {
      tokenIdentifier: "demo|ali",
      name: "Ali",
      email: "ali@example.com",
      role: "user",
      trustedLender: false,
    });

    const drill = await ctx.db.insert("tools", {
      ownerId: sara,
      name: "Cordless drill",
      category: "power tools",
      condition: "good",
      description: "18V with two batteries and a bit set.",
    });
    const tent = await ctx.db.insert("tools", {
      ownerId: sara,
      name: "4-person tent",
      category: "camping",
      condition: "like new",
      description: "Easy pop-up, fits in a car boot.",
    });
    await ctx.db.insert("tools", {
      ownerId: ali,
      name: "Hedge trimmer",
      category: "garden",
      condition: "fair",
      description: "",
    });

    // One overdue loan (for the reminder workflow) and one pending request.
    await ctx.db.insert("loans", {
      toolId: drill,
      ownerId: sara,
      borrowerId: ali,
      startDate: day(-5),
      endDate: day(-2),
      status: "approved",
    });
    await ctx.db.insert("loans", {
      toolId: tent,
      ownerId: sara,
      borrowerId: ali,
      startDate: day(3),
      endDate: day(5),
      status: "pending",
    });
    return "seeded";
  },
});
