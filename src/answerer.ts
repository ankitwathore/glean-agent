// Implements the `answerer` role from DUTIES.md and skills/format-citations.
// Generates an answer strictly grounded in the chunks it is given, enforces
// citation formatting, and never fetches new sources itself (RULES.md).

import Anthropic from "@anthropic-ai/sdk";
import type { SearchChunk } from "./retriever";
import type { Citation, Turn } from "./types";

export interface AnswerOptions {
  /** Prior conversation turns, for context only — never a source of new citable facts. */
  history?: Turn[];
}

export type AnswerOutcome =
  | { type: "answer"; answer: string; citations: Citation[] }
  | { type: "refusal"; answer: string };

const NO_SOURCE_MESSAGE =
  "I don't have a permitted source for that. No accessible document matched this query.";

let _client: Anthropic | null = null;
function getClient(): Anthropic {
  if (!_client) {
    _client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  }
  return _client;
}

function buildHistoryTranscript(history: Turn[]): string {
  if (history.length === 0) return "";
  const lines = history.map((turn) => `${turn.role === "user" ? "User" : "Assistant"}: ${turn.text}`);
  return (
    `Prior conversation, for context only — it does not change which sources ` +
    `you may cite:\n${lines.join("\n")}\n\n`
  );
}

function buildPrompt(query: string, chunks: SearchChunk[], history: Turn[]): string {
  const idToIndex = new Map(chunks.map((c, i) => [c.id, i + 1]));

  const sources = chunks
    .map((c, i) => {
      const n = i + 1;
      let block = `[${n}] id=${c.id} connector=${c.connector} title="${c.title}" url=${c.url}\n${c.content}`;
      if (c.relation) {
        const targetN = idToIndex.get(c.relation.targetId);
        if (targetN) {
          const verb = c.relation.type === "supersedes" ? "superseding" : "superseded by";
          block += `\nNote: this document is marked as ${verb} [${targetN}] "${c.relation.targetTitle}".`;
        }
      }
      return block;
    })
    .join("\n\n");

  return `You are the answerer role in a permission-aware enterprise search agent.
You may ONLY use the sources below. Do not use outside knowledge.

${buildHistoryTranscript(history)}Rules:
- Every factual claim must cite a source by its bracketed number, e.g. [1].
- If sources conflict or duplicate each other, say so explicitly.
- Where a source is explicitly annotated as superseding or superseded by
  another listed source, you must state that relationship in your answer
  rather than presenting both as independently valid.
- Do not invent sources, titles, or facts not present in the sources.
- Be concise and direct. If this is a follow-up question, answer it as a
  continuation of the conversation rather than repeating earlier context.

Query: ${query}

Sources:
${sources}

Respond with the answer text only, using [n] markers inline for citations.`;
}

/**
 * Parses which [n] markers were actually used in the answer text, so we
 * only attach citations for sources the model actually cited — guards
 * against RULES.md rule 3 (never fabricate/over-attach a source).
 */
function extractCitedIndices(answerText: string, chunkCount: number): number[] {
  const found = new Set<number>();
  const re = /\[(\d+)\]/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(answerText)) !== null) {
    const n = parseInt(match[1], 10);
    if (n >= 1 && n <= chunkCount) found.add(n);
  }
  return [...found].sort((a, b) => a - b);
}

/**
 * Generates a grounded answer from `chunks` (as produced by retriever.ts).
 * Enforces: no chunks -> refuse (RULES.md rule 5); answer with claims but
 * no citations -> treated as malformed and rejected (RULES.md rule 7).
 * `options.history` is context for coherent follow-ups only — the citable
 * universe is always exactly `chunks`, never anything mentioned in history.
 */
export async function answer(
  query: string,
  chunks: SearchChunk[],
  options: AnswerOptions = {}
): Promise<AnswerOutcome> {
  if (chunks.length === 0) {
    return { type: "refusal", answer: NO_SOURCE_MESSAGE };
  }

  const client = getClient();
  const response = await client.messages.create({
    model: "claude-sonnet-4-5",
    max_tokens: 1024,
    messages: [{ role: "user", content: buildPrompt(query, chunks, options.history ?? []) }],
  });

  const answerText = response.content
    .filter((block): block is Anthropic.TextBlock => block.type === "text")
    .map((block) => block.text)
    .join("\n")
    .trim();

  const citedIndices = extractCitedIndices(answerText, chunks.length);

  const citations: Citation[] = citedIndices.map((n) => {
    const chunk = chunks[n - 1];
    return {
      sourceId: chunk.id,
      connector: chunk.connector,
      title: chunk.title,
      url: chunk.url,
      snippet: chunk.snippet,
      relation: chunk.relation,
    };
  });

  if (citations.length === 0) {
    // Malformed per RULES.md rule 7: an answer with claims must have citations.
    return {
      type: "refusal",
      answer: "I couldn't produce a properly cited answer from the permitted sources for this query.",
    };
  }

  return { type: "answer", answer: answerText, citations };
}
