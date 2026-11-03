"use client";

import { Show, SignInButton, UserButton } from "@clerk/nextjs";
import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { Dashboard } from "@/components/Dashboard";

export default function Home() {
  return (
    <main className="mx-auto max-w-5xl px-4 py-8">
      <header className="mb-8 flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-emerald-800">LendLoop</h1>
          <p className="text-stone-600">Borrow what you need. Lend what you don&apos;t.</p>
        </div>
        <Show when="signed-in">
          <UserButton />
        </Show>
      </header>

      <Show when="signed-out">
        <PublicTools />
      </Show>
      <Show when="signed-in">
        <Dashboard />
      </Show>
    </main>
  );
}

function PublicTools() {
  const tools = useQuery(api.tools.listPublic);
  return (
    <section className="space-y-4">
      <div className="card flex flex-wrap items-center justify-between gap-3">
        <p className="text-stone-700">
          Neighbors share drills, ladders, tents and more. Sign in to list a tool or request one.
        </p>
        <SignInButton mode="modal">
          <button className="btn">Sign in to lend or borrow</button>
        </SignInButton>
      </div>
      <h2 className="text-lg font-semibold">Tools in the loop</h2>
      {tools === undefined ? (
        <p className="text-stone-500">Loading…</p>
      ) : tools.length === 0 ? (
        <p className="text-stone-500">No tools listed yet. Be the first!</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {tools.map((t) => (
            <li key={t._id} className="card">
              <p className="font-medium">{t.name}</p>
              <p className="text-sm capitalize text-stone-500">{t.category}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
