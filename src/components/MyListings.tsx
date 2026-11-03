"use client";

import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { CATEGORIES, CONDITIONS } from "../../convex/constants";
import { type Category, ErrorText, StatusBadge, useAction } from "./shared";

type Condition = (typeof CONDITIONS)[number];
type ToolInput = { name: string; category: Category; condition: Condition; description: string };

const EMPTY: ToolInput = { name: "", category: "power tools", condition: "good", description: "" };

export function MyListings() {
  const tools = useQuery(api.tools.mine);
  const create = useMutation(api.tools.create);
  const [editing, setEditing] = useState<Id<"tools"> | null>(null);

  return (
    <section className="grid gap-6 md:grid-cols-[1fr_1.4fr]">
      <div className="card">
        <h2 className="mb-3 font-semibold">List a tool</h2>
        <ToolForm initial={EMPTY} submitLabel="Add listing" onSubmit={(v) => create(v)} resetOnSuccess />
      </div>
      <div className="space-y-3">
        <h2 className="font-semibold">Your listings</h2>
        {tools === undefined ? (
          <p className="text-stone-500">Loading…</p>
        ) : tools.length === 0 ? (
          <p className="text-stone-500">You haven&apos;t listed anything yet.</p>
        ) : (
          tools.map((t) =>
            editing === t._id ? (
              <EditCard key={t._id} tool={t} onDone={() => setEditing(null)} />
            ) : (
              <ListingCard key={t._id} tool={t} onEdit={() => setEditing(t._id)} />
            ),
          )
        )}
      </div>
    </section>
  );
}

type Tool = ToolInput & { _id: Id<"tools">; status: string };

function ListingCard({ tool, onEdit }: { tool: Tool; onEdit: () => void }) {
  const remove = useMutation(api.tools.remove);
  const { run, error } = useAction(remove);
  return (
    <div className="card">
      <div className="flex items-start justify-between">
        <div>
          <p className="font-medium">{tool.name}</p>
          <p className="text-sm capitalize text-stone-500">
            {tool.category} · {tool.condition}
          </p>
        </div>
        <StatusBadge status={tool.status} />
      </div>
      {tool.description && <p className="mt-2 text-sm text-stone-700">{tool.description}</p>}
      <div className="mt-3 flex gap-2">
        <button className="btn-ghost" onClick={onEdit}>
          Edit
        </button>
        <button
          className="btn-danger"
          onClick={() => confirm(`Delete "${tool.name}"?`) && run({ toolId: tool._id })}
        >
          Delete
        </button>
      </div>
      <ErrorText error={error} />
    </div>
  );
}

function EditCard({ tool, onDone }: { tool: Tool; onDone: () => void }) {
  const update = useMutation(api.tools.update);
  return (
    <div className="card">
      <ToolForm
        initial={tool}
        submitLabel="Save"
        onSubmit={async (v) => {
          await update({ toolId: tool._id, ...v });
          onDone();
        }}
        onCancel={onDone}
      />
    </div>
  );
}

function ToolForm({
  initial,
  submitLabel,
  onSubmit,
  onCancel,
  resetOnSuccess,
}: {
  initial: ToolInput;
  submitLabel: string;
  onSubmit: (v: ToolInput) => Promise<unknown>;
  onCancel?: () => void;
  resetOnSuccess?: boolean;
}) {
  const [v, setV] = useState<ToolInput>({
    name: initial.name,
    category: initial.category,
    condition: initial.condition,
    description: initial.description,
  });
  const { run, error, busy } = useAction(onSubmit);

  return (
    <form
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        if ((await run(v)) && resetOnSuccess) setV(EMPTY);
      }}
    >
      <input
        className="input"
        placeholder="Tool name, e.g. Cordless drill"
        maxLength={80}
        value={v.name}
        onChange={(e) => setV({ ...v, name: e.target.value })}
        required
      />
      <div className="flex gap-2">
        <select
          className="input"
          value={v.category}
          onChange={(e) => setV({ ...v, category: e.target.value as Category })}
        >
          {CATEGORIES.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <select
          className="input"
          value={v.condition}
          onChange={(e) => setV({ ...v, condition: e.target.value as Condition })}
        >
          {CONDITIONS.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </div>
      <textarea
        className="input"
        rows={3}
        maxLength={500}
        placeholder="Short description (optional)"
        value={v.description}
        onChange={(e) => setV({ ...v, description: e.target.value })}
      />
      <div className="flex gap-2">
        <button className="btn" disabled={busy}>
          {submitLabel}
        </button>
        {onCancel && (
          <button type="button" className="btn-ghost" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
      <ErrorText error={error} />
    </form>
  );
}
