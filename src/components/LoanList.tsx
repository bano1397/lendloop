"use client";

import type { FunctionReturnType } from "convex/server";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { ErrorText, StatusBadge, timeAgo, useAction } from "./shared";

type Loan = FunctionReturnType<typeof api.loans.myRequests>[number];
type Mode = "borrower" | "owner" | "admin";

export function LoanList({ mode }: { mode: Mode }) {
  const borrower = useQuery(api.loans.myRequests, mode === "borrower" ? {} : "skip");
  const owner = useQuery(api.loans.incoming, mode === "owner" ? {} : "skip");
  const admin = useQuery(api.loans.all, mode === "admin" ? {} : "skip");
  const loans = mode === "borrower" ? borrower : mode === "owner" ? owner : admin;

  if (loans === undefined) return <p className="text-stone-500">Loading…</p>;
  if (loans.length === 0) {
    return (
      <p className="text-stone-500">
        {mode === "borrower" ? "You haven't requested anything yet." : "Nothing here yet."}
      </p>
    );
  }
  return (
    <ul className="space-y-3">
      {loans.map((l) => (
        <LoanCard key={l._id} loan={l} mode={mode} />
      ))}
    </ul>
  );
}

const ACTIVITY_LABEL = {
  request_notification: "Notification",
  overdue_reminder: "Reminder",
} as const;

function LoanCard({ loan, mode }: { loan: Loan; mode: Mode }) {
  const respond = useMutation(api.loans.respond);
  const markReturned = useMutation(api.loans.markReturned);
  const cancel = useMutation(api.loans.cancel);
  const r = useAction(respond);
  const ret = useAction(markReturned);
  const c = useAction(cancel);
  const error = r.error ?? ret.error ?? c.error;

  return (
    <li className="card">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-medium">{loan.toolName}</p>
          <p className="text-sm text-stone-600">
            {loan.startDate} → {loan.endDate}
            {mode !== "borrower" && <> · borrower: {loan.borrowerName}</>}
            {mode !== "owner" && <> · lender: {loan.ownerName}</>}
          </p>
        </div>
        <div className="flex gap-1">
          <StatusBadge status={loan.status} />
          {loan.overdue && <StatusBadge status="overdue" />}
        </div>
      </div>

      {loan.activity.length > 0 && (
        <ul className="mt-2 space-y-0.5 text-xs text-stone-500">
          {loan.activity.map((a, i) => (
            <li key={i}>
              {ACTIVITY_LABEL[a.kind]} {a.status === "sent" ? "sent" : a.status} {timeAgo(a.at)}
            </li>
          ))}
        </ul>
      )}

      <div className="mt-3 flex gap-2">
        {mode === "owner" && loan.status === "pending" && (
          <>
            <button className="btn" disabled={r.busy} onClick={() => r.run({ loanId: loan._id, decision: "approved" })}>
              Approve
            </button>
            <button className="btn-ghost" disabled={r.busy} onClick={() => r.run({ loanId: loan._id, decision: "declined" })}>
              Decline
            </button>
          </>
        )}
        {mode === "owner" && loan.status === "approved" && (
          <button className="btn" disabled={ret.busy} onClick={() => ret.run({ loanId: loan._id })}>
            Mark returned
          </button>
        )}
        {mode === "borrower" && loan.status === "pending" && (
          <button className="btn-ghost" disabled={c.busy} onClick={() => c.run({ loanId: loan._id })}>
            Cancel request
          </button>
        )}
      </div>
      <ErrorText error={error} />
    </li>
  );
}
