"use client";

import { Check, ThumbsDown, ThumbsUp } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { cn } from "@/lib/utils";

type Page = "check" | "scan" | "start" | "install" | "learn";
type State =
  | { step: "ask" }
  | { step: "note"; helpful: boolean; id: number; token: string }
  | { step: "sending" }
  | { step: "done"; helpful?: boolean }
  | { step: "off" };

async function send(body: unknown): Promise<{ ok: boolean; id?: number; token?: string }> {
  try {
    const res = await fetch("/api/feedback", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return (await res.json()) as { ok: boolean; id?: number; token?: string };
  } catch {
    return { ok: false };
  }
}

/**
 * "Was this helpful?" with an optional note. Sends only what the person clicks or types (plus the grade
 * on screen); nothing about who they are. Hides itself if feedback isn't switched on.
 */
export function FeedbackPrompt({ page, grade, className }: { page: Page; grade?: string; className?: string }) {
  const [state, setState] = useState<State>({ step: "ask" });
  const [comment, setComment] = useState("");
  const [contact, setContact] = useState("");

  if (state.step === "off") return null;

  async function vote(helpful: boolean) {
    setState({ step: "sending" });
    const r = await send({ page, helpful, ...(grade && /^[ABCDF]$/.test(grade) ? { grade } : {}) });
    if (!r.ok || !r.id || !r.token) return setState({ step: "off" });
    setState({ step: "note", helpful, id: r.id, token: r.token });
  }

  async function addNote(e: React.FormEvent) {
    e.preventDefault();
    if (state.step !== "note") return;
    const { helpful, id, token } = state;
    if (comment.trim() || contact.trim()) {
      setState({ step: "sending" });
      await send({ id, token, comment: comment.trim() || undefined, contact: contact.trim() || undefined });
    }
    setState({ step: "done", helpful });
  }

  return (
    <div className={cn("sheet rounded-2xl p-5", className)} aria-live="polite">
      {(state.step === "ask" || state.step === "sending") && (
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-[15px] font-medium text-ink">Was this helpful?</p>
          <div className="flex gap-2">
            {[true, false].map((up) => (
              <button
                key={String(up)}
                type="button"
                disabled={state.step === "sending"}
                onClick={() => vote(up)}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-ink/12 bg-card px-3.5 text-[14px] text-ink transition-colors hover:bg-paper-2 disabled:opacity-50"
              >
                {up ? <ThumbsUp className="size-4" /> : <ThumbsDown className="size-4" />} {up ? "Yes" : "No"}
              </button>
            ))}
          </div>
        </div>
      )}

      {state.step === "note" && (
        <form onSubmit={addNote} className="space-y-3">
          <p className="text-[15px] font-medium text-ink">
            {state.helpful ? "Thanks! What would make it even better?" : "Thanks for saying. What was missing or confusing?"}{" "}
            <span className="font-normal text-ink/55">Optional.</span>
          </p>
          <textarea
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            maxLength={1000}
            rows={3}
            placeholder={state.helpful ? "A feature, a language, a server you'd like covered…" : "What did you expect to see?"}
            className="w-full rounded-xl border border-ink/12 bg-card px-3.5 py-2.5 text-[15px] text-ink placeholder:text-ink/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <input
            type="text"
            value={contact}
            onChange={(e) => setContact(e.target.value)}
            maxLength={200}
            placeholder="Email or @handle, only if you'd like a reply"
            autoComplete="email"
            className="w-full rounded-xl border border-ink/12 bg-card px-3.5 py-2.5 text-[15px] text-ink placeholder:text-ink/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" className="h-10 rounded-xl bg-ink px-4 text-[14px] font-medium text-paper">
              {comment.trim() || contact.trim() ? "Send" : "Skip"}
            </button>
            <p className="text-[12.5px] text-ink/55">
              We keep only what you type here.{" "}
              <Link href="/privacy" className="underline underline-offset-2">
                Privacy
              </Link>
            </p>
          </div>
        </form>
      )}

      {state.step === "done" && (
        <p className="flex items-center gap-2 text-[15px] text-ink">
          <Check className="size-4 text-mint-ink" /> Thank you. This goes straight to the person building pqe.
        </p>
      )}
    </div>
  );
}
