"use client";

import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { useEffect, useState } from "react";
import { api } from "../../convex/_generated/api";
import { AdminPanel } from "./AdminPanel";
import { BrowseTools } from "./BrowseTools";
import { LoanList } from "./LoanList";
import { MyListings } from "./MyListings";

const TABS = ["Browse", "My listings", "My requests", "Incoming requests", "Admin"] as const;
type Tab = (typeof TABS)[number];

export function Dashboard() {
  const { isAuthenticated } = useConvexAuth();
  const store = useMutation(api.users.store);
  const me = useQuery(api.users.me, isAuthenticated ? {} : "skip");
  const [tab, setTab] = useState<Tab>("Browse");

  // Create/refresh the user row once Convex has a valid Clerk token.
  useEffect(() => {
    if (isAuthenticated) void store();
  }, [isAuthenticated, store]);

  if (!me) return <p className="text-stone-500">Loading your account…</p>;

  const tabs = TABS.filter((t) => t !== "Admin" || me.role === "admin");
  return (
    <div>
      <p className="mb-4 text-sm text-stone-600">
        Hi {me.name}
        {me.role === "admin" && <span className="badge ml-2 bg-purple-100 text-purple-800">admin</span>}
        {me.trustedLender && (
          <span className="badge ml-2 bg-amber-100 text-amber-800">Trusted Lender</span>
        )}
      </p>
      <nav className="mb-6 flex flex-wrap gap-2 border-b border-stone-200 pb-3">
        {tabs.map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={tab === t ? "btn" : "btn-ghost"}
          >
            {t}
          </button>
        ))}
      </nav>
      {tab === "Browse" && <BrowseTools />}
      {tab === "My listings" && <MyListings />}
      {tab === "My requests" && <LoanList mode="borrower" />}
      {tab === "Incoming requests" && <LoanList mode="owner" />}
      {tab === "Admin" && me.role === "admin" && <AdminPanel />}
    </div>
  );
}
