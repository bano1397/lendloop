"use client";

import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { CATEGORIES } from "../../convex/constants";
import { type Category, ErrorText, StatusBadge, useAction } from "./shared";

export function BrowseTools() {
  const [category, setCategory] = useState<Category | "">("");
  const tools = useQuery(api.tools.list, category ? { category } : {});

  return (
    <section>
      <div className="mb-4 flex items-center gap-2">
        <label htmlFor="category" className="text-sm text-stone-600">
          Category
        </label>
        <select
          id="category"
          className="input max-w-xs"
          value={category}
          onChange={(e) => setCategory(e.target.value as Category | "")}
        >
          <option value="">All</option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>
      {tools === undefined ? (
        <p className="text-stone-500">Loading…</p>
      ) : tools.length === 0 ? (
        <p className="text-stone-500">No tools in this category yet.</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {tools.map((t) => (
            <li key={t._id} className="card space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-medium">{t.name}</p>
                  <p className="text-sm capitalize text-stone-500">
                    {t.category} · {t.condition}
                  </p>
                </div>
                <StatusBadge status={t.status} />
              </div>
              {t.description && <p className="text-sm text-stone-700">{t.description}</p>}
              <p className="text-xs text-stone-500">
                Lent by {t.isMine ? "you" : t.ownerName}
                {t.ownerTrusted && (
                  <span className="badge ml-2 bg-amber-100 text-amber-800">Trusted Lender</span>
                )}
              </p>
              {!t.isMine && <RequestForm toolId={t._id} />}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function RequestForm({ toolId }: { toolId: Id<"tools"> }) {
  const request = useMutation(api.loans.request);
  const { run, error, busy } = useAction(request);
  const today = new Date().toISOString().slice(0, 10);
  const [startDate, setStart] = useState(today);
  const [endDate, setEnd] = useState(today);
  const [sent, setSent] = useState(false);

  if (sent) return <p className="text-sm text-emerald-700">Request sent ✓</p>;
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await run({ toolId, startDate, endDate })) setSent(true);
      }}
    >
      <label className="text-xs text-stone-600">
        From
        <input type="date" className="input" min={today} value={startDate} onChange={(e) => setStart(e.target.value)} required />
      </label>
      <label className="text-xs text-stone-600">
        To
        <input type="date" className="input" min={startDate} value={endDate} onChange={(e) => setEnd(e.target.value)} required />
      </label>
      <button className="btn" disabled={busy}>
        Request to borrow
      </button>
      <ErrorText error={error} />
    </form>
  );
}
