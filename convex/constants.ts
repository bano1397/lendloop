// Plain values shared by the schema and the UI (kept free of server imports).
export const CATEGORIES = [
  "power tools",
  "hand tools",
  "garden",
  "kitchen",
  "camping",
  "cleaning",
  "other",
] as const;

export const CONDITIONS = ["like new", "good", "fair", "worn"] as const;

export const LOAN_STATUSES = ["pending", "approved", "declined", "cancelled", "returned"] as const;
