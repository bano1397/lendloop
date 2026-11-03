"use client";

import { ConvexError } from "convex/values";
import { useState } from "react";
import { CATEGORIES } from "../../convex/constants";

export type Category = (typeof CATEGORIES)[number];

export function errorMessage(e: unknown): string {
  if (e instanceof ConvexError) return String(e.data);
  return "Something went wrong. Please try again.";
}

// Runs a mutation and surfaces server-side validation errors next to the control.
export function useAction<A extends unknown[]>(fn: (...args: A) => Promise<unknown>) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (...args: A) => {
    setError(null);
    setBusy(true);
    try {
      await fn(...args);
      return true;
    } catch (e) {
      setError(errorMessage(e));
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { run, error, busy };
}

export function ErrorText({ error }: { error: string | null }) {
  return error ? <p className="mt-2 text-sm text-red-700">{error}</p> : null;
}

const STATUS_STYLES: Record<string, string> = {
  available: "bg-emerald-100 text-emerald-800",
  "on loan": "bg-stone-200 text-stone-700",
  pending: "bg-amber-100 text-amber-800",
  approved: "bg-emerald-100 text-emerald-800",
  declined: "bg-red-100 text-red-800",
  cancelled: "bg-stone-200 text-stone-600",
  returned: "bg-sky-100 text-sky-800",
  overdue: "bg-red-600 text-white",
};

export function StatusBadge({ status }: { status: string }) {
  return <span className={`badge ${STATUS_STYLES[status] ?? "bg-stone-100"}`}>{status}</span>;
}

export function timeAgo(ms: number): string {
  const minutes = Math.round((Date.now() - ms) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}
