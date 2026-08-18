// Implements the `answerer` role from DUTIES.md and skills/format-citations.
// Generates an answer strictly grounded in the chunks it is given, enforces
// citation formatting, and never fetches new sources itself (RULES.md).

import Anthropic from "@anthropic-ai/sdk";
import type { DriveChunk } from "./retriever";

export interface Citation {
  sourceId: string;
  title: string;
  url: string;
  snippet: string;
}

export interface AnswerResult {
  answer: string;
  citations: Citation[];
}

const NO_SOURCE_MESSAGE =
  "I don't have a permitted source for that. No accessible document matched this query.";

let _client: Anthropic | null = null;
function getClient(): Anthropic {
  if (!_client) {
    _client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  }
  return _client;
}

function buildPrompt(query: string, chunks: DriveChunk[]): string {
  const sources = chunks
    .map(
      (c, i) =>
        `[${i + 1}] id=${c.id} title="${c.title}" url=${c.url}\n${c.content}`
    )
    .join("\n\n");

  return `You are the answerer role in a permission-aware enterprise search agent.
You may ONLY use the sources below. Do not use outside knowledge.

Rules:
- Every factual claim must cite a source by its bracketed number, e.g. [1].
- If sources conflict or duplicate each other, say so explicitly.
- Do not invent sources, titles, or facts not present in the sources.
- Be concise and direct.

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
 */
export async function answer(query: string, chunks: DriveChunk[]): Promise<AnswerResult> {
  if (chunks.length === 0) {
    return { answer: NO_SOURCE_MESSAGE, citations: [] };
  }

  const client = getClient();
  const response = await client.messages.create({
    model: "claude-sonnet-4-5",
    max_tokens: 1024,
    messages: [{ role: "user", content: buildPrompt(query, chunks) }],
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
      title: chunk.title,
      url: chunk.url,
      snippet: chunk.snippet,
    };
  });

  if (citations.length === 0) {
    // Malformed per RULES.md rule 7: an answer with claims must have citations.
    return {
      answer:
        "I couldn't produce a properly cited answer from the permitted sources for this query.",
      citations: [],
    };
  }

  return { answer: answerText, citations };
}
