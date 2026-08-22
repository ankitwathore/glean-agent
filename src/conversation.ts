// Pure conversation-mechanics helpers used by the orchestrator (src/index.ts).
// Deliberately separate from the Next.js route handler so these functions —
// the ones actually worth unit-testing — have no framework imports at all.

import type { SearchChunk } from "./retriever";
import type { Turn } from "./types";

const MIN_SCORE = 1;
const AMBIGUITY_RATIO = 0.8;

/**
 * Turns an elliptical follow-up ("what about the on-call one?") into
 * something the term-overlap retriever can actually search on, by
 * concatenating the most recent user turn's text onto the new query. Pure
 * and cheap — the retriever itself stays unaware conversations exist at all.
 */
export function reformulateQuery(history: Turn[], query: string): string {
  const lastUser = [...history].reverse().find((t) => t.role === "user");
  return lastUser ? `${lastUser.text} ${query}` : query;
}

/**
 * Structural ambiguity check on this turn's *fresh* retrieval only (never
 * on carried-forward chunks, which already survived disambiguation earlier
 * in the conversation): if the top two candidates score close together,
 * the query doesn't clearly pick one document over the other. Deterministic
 * and free — no LLM call, and no reliance on the model reliably
 * self-reporting uncertainty.
 *
 * A tie between two chunks the retriever already knows are related (one
 * supersedes/conflicts with the other) is NOT this kind of ambiguity — it's
 * exactly the case the answerer is equipped to explain via that structured
 * relation, so it's excluded here rather than short-circuited into a
 * clarifying question the relation already answers.
 */
export function detectAmbiguity(fresh: SearchChunk[]): SearchChunk[] | null {
  if (fresh.length < 2) return null;
  const [top] = fresh;
  if (top.score == null || top.score < MIN_SCORE) return null;

  const threshold = top.score * AMBIGUITY_RATIO;
  const tied = fresh.filter((c) => c.score != null && c.score >= threshold);
  if (tied.length < 2) return null;

  const allRelated = tied.every((c) =>
    tied.some(
      (other) => other.id !== c.id && (c.relation?.targetId === other.id || other.relation?.targetId === c.id)
    )
  );
  return allRelated ? null : tied;
}

export function dedupeById(chunks: SearchChunk[]): SearchChunk[] {
  const seen = new Set<string>();
  const out: SearchChunk[] = [];
  for (const chunk of chunks) {
    if (seen.has(chunk.id)) continue;
    seen.add(chunk.id);
    out.push(chunk);
  }
  return out;
}
