import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query, type QueryCtx } from "./_generated/server";
import { requireUser } from "./lib/auth";
import { todayUtc } from "./lib/dates";
import { category, condition } from "./schema";

const MAX_NAME = 80;
const MAX_DESCRIPTION = 500;

function cleanInput(name: string, description: string) {
  const n = name.trim();
  const d = description.trim();
  if (!n || n.length > MAX_NAME) throw new ConvexError(`Name must be 1-${MAX_NAME} characters`);
  if (d.length > MAX_DESCRIPTION) {
    throw new ConvexError(`Description must be at most ${MAX_DESCRIPTION} characters`);
  }
  return { name: n, description: d };
}

async function availability(ctx: QueryCtx, toolId: Id<"tools">) {
  const today = todayUtc();
  const loans = await ctx.db
    .query("loans")
    .withIndex("by_tool", (q) => q.eq("toolId", toolId))
    .collect();
  const onLoan = loans.some(
    (l) => l.status === "approved" && l.startDate <= today,
  );
  return onLoan ? ("on loan" as const) : ("available" as const);
}

// Public, unauthenticated: names and categories only. No owner data leaves the server.
export const listPublic = query({
  args: {},
  handler: async (ctx) => {
    const tools = await ctx.db.query("tools").order("desc").take(100);
    return tools.map((t) => ({ _id: t._id, name: t.name, category: t.category }));
  },
});

export const list = query({
  args: { category: v.optional(category) },
  handler: async (ctx, { category }) => {
    const me = await requireUser(ctx);
    const tools = category
      ? await ctx.db
          .query("tools")
          .withIndex("by_category", (q) => q.eq("category", category))
          .collect()
      : await ctx.db.query("tools").collect();

    return await Promise.all(
      tools.map(async (t) => {
        const owner = await ctx.db.get(t.ownerId);
        return {
          ...publicFields(t),
          isMine: t.ownerId === me._id,
          // First name only: enough to coordinate, no email or contact details.
          ownerName: owner?.name ?? "Neighbor",
          ownerTrusted: owner?.trustedLender ?? false,
          status: await availability(ctx, t._id),
        };
      }),
    );
  },
});

export const mine = query({
  args: {},
  handler: async (ctx) => {
    const me = await requireUser(ctx);
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_owner", (q) => q.eq("ownerId", me._id))
      .collect();
    return await Promise.all(
      tools.map(async (t) => ({ ...publicFields(t), status: await availability(ctx, t._id) })),
    );
  },
});

function publicFields(t: Doc<"tools">) {
  return {
    _id: t._id,
    name: t.name,
    category: t.category,
    condition: t.condition,
    description: t.description,
  };
}

export const create = mutation({
  args: { name: v.string(), category, condition, description: v.string() },
  handler: async (ctx, args) => {
    const me = await requireUser(ctx);
    const { name, description } = cleanInput(args.name, args.description);
    return await ctx.db.insert("tools", {
      ownerId: me._id,
      name,
      description,
      category: args.category,
      condition: args.condition,
    });
  },
});

export const update = mutation({
  args: {
    toolId: v.id("tools"),
    name: v.string(),
    category,
    condition,
    description: v.string(),
  },
  handler: async (ctx, { toolId, ...args }) => {
    const me = await requireUser(ctx);
    const tool = await ctx.db.get(toolId);
    if (!tool) throw new ConvexError("Tool not found");
    // Editing is owner-only. Admins moderate by removing, not by rewriting listings.
    if (tool.ownerId !== me._id) throw new ConvexError("You can only edit your own listings");
    const { name, description } = cleanInput(args.name, args.description);
    await ctx.db.patch(toolId, {
      name,
      description,
      category: args.category,
      condition: args.condition,
    });
  },
});

export const remove = mutation({
  args: { toolId: v.id("tools") },
  handler: async (ctx, { toolId }) => {
    const me = await requireUser(ctx);
    const tool = await ctx.db.get(toolId);
    if (!tool) throw new ConvexError("Tool not found");
    if (tool.ownerId !== me._id && me.role !== "admin") {
      throw new ConvexError("You can only delete your own listings");
    }
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_tool", (q) => q.eq("toolId", toolId))
      .collect();
    if (loans.some((l) => l.status === "approved")) {
      throw new ConvexError("This tool is on loan. Mark it returned before removing it.");
    }
    // Close open requests so borrowers are not left waiting on a deleted tool.
    for (const loan of loans) {
      if (loan.status === "pending") await ctx.db.patch(loan._id, { status: "cancelled" });
    }
    await ctx.db.delete(toolId);
  },
});
