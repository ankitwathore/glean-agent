// Next.js API route / Vercel serverless handler.
// Orchestrates: retriever (role) -> answerer (role), per DUTIES.md.
// This is the only place the two roles are wired together — it also owns
// everything that's about *conversations* rather than either role's job:
// reformulating follow-ups into a searchable query, deciding when evidence
// is too ambiguous to answer outright, and re-verifying permission on any
// chunk carried forward from earlier in the thread.

import type { NextApiRequest, NextApiResponse } from "next";
import { retrieve, getById } from "./retriever";
import { answer } from "./answerer";
import { reformulateQuery, detectAmbiguity, dedupeById } from "./conversation";
import type { AgentResponse, Turn } from "./types";

interface RequestBody {
  query?: string;
  userId?: string;
  /** Prior turns in this conversation, resent by the client on every request. */
  history?: Turn[];
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<AgentResponse | { error: string }>
) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed. Use POST." });
  }

  const { query, userId, history } = (req.body ?? {}) as RequestBody;

  if (!query || typeof query !== "string") {
    return res.status(400).json({ error: "Missing required field: query" });
  }
  if (!userId || typeof userId !== "string") {
    return res.status(400).json({ error: "Missing required field: userId" });
  }

  const turns: Turn[] = Array.isArray(history) ? history : [];

  const searchQuery = reformulateQuery(turns, query);
  const fresh = retrieve(searchQuery, userId);

  const ambiguous = detectAmbiguity(fresh);
  if (ambiguous) {
    const names = ambiguous.map((c) => `"${c.title}"`).join(", ");
    return res.status(200).json({
      type: "clarify",
      question: `I found a few possibly-relevant documents but I'm not sure which you mean: ${names}. Could you clarify, or add more detail?`,
      permissionsChecked: true,
    });
  }

  // Re-verify (never trust) any chunk cited earlier in this conversation:
  // getById() re-checks the ACL against the current userId on every call,
  // so a client that tampers with its own history just gets nothing back
  // for an id it isn't permitted to see — never a leak (RULES.md rule 2).
  const priorCitedIds = [
    ...new Set(
      turns.flatMap((t) => (t.citations ? t.citations.map((c) => c.sourceId) : []))
    ),
  ];
  const carried = getById(priorCitedIds, userId);
  const chunks = dedupeById([...fresh, ...carried]);

  const result = await answer(query, chunks, { history: turns });

  if (result.type === "refusal") {
    return res.status(200).json({ type: "refusal", answer: result.answer, permissionsChecked: true });
  }

  return res.status(200).json({
    type: "answer",
    answer: result.answer,
    citations: result.citations,
    permissionsChecked: true,
  });
}
