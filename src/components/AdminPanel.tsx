"use client";

import { useMutation, useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { LoanList } from "./LoanList";
import { ErrorText, useAction } from "./shared";

export function AdminPanel() {
  const users = useQuery(api.users.list);
  const tools = useQuery(api.tools.list, {});
  const setTrusted = useMutation(api.users.setTrusted);
  const remove = useMutation(api.tools.remove);
  const trust = useAction(setTrusted);
  const del = useAction(remove);

  return (
    <div className="space-y-8">
      <section>
        <h2 className="mb-3 font-semibold">Members</h2>
        <ul className="divide-y divide-stone-200 rounded-xl border border-stone-200 bg-white">
          {users?.map((u) => (
            <li key={u._id} className="flex items-center justify-between px-4 py-2 text-sm">
              <span>
                {u.name} <span className="text-stone-500">{u.email}</span>
                {u.role === "admin" && <span className="badge ml-2 bg-purple-100 text-purple-800">admin</span>}
              </span>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={u.trustedLender}
                  onChange={(e) => trust.run({ userId: u._id, trusted: e.target.checked })}
                />
                Trusted Lender
              </label>
            </li>
          ))}
        </ul>
        <ErrorText error={trust.error} />
      </section>

      <section>
        <h2 className="mb-3 font-semibold">All listings</h2>
        <ul className="divide-y divide-stone-200 rounded-xl border border-stone-200 bg-white">
          {tools?.map((t) => (
            <li key={t._id} className="flex items-center justify-between px-4 py-2 text-sm">
              <span>
                {t.name} <span className="text-stone-500">by {t.ownerName}</span>
              </span>
              <button
                className="btn-danger"
                onClick={() => confirm(`Remove "${t.name}"?`) && del.run({ toolId: t._id })}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
        <ErrorText error={del.error} />
      </section>

      <section>
        <h2 className="mb-3 font-semibold">All loans</h2>
        <LoanList mode="admin" />
      </section>
    </div>
  );
}
