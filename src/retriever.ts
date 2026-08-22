// Implements skills/retrieve-from-drive/SKILL.md and the tool contracts in
// tools/*.yaml. Originally Drive-only; now spans every `implemented`
// connector in src/connectors.ts, all through the same permission-gate
// pattern.
//
// Backed by mock data (no live credentials configured for this submission).
// The output shape and permission-filtering behavior match what a real
// connector-backed implementation would return, so swapping any one
// connector for a live API client requires no change to the interface below.

import type { Relation } from "./types";
import { IMPLEMENTED_CONNECTOR_IDS, type ConnectorId } from "./connectors.ts";

export type PermissionLevel = "owner" | "editor" | "viewer" | "none";

export interface SearchChunk {
  id: string;
  connector: ConnectorId;
  title: string;
  url: string;
  snippet: string;
  content: string;
  permissionLevel: PermissionLevel;
  /** Relevance score for this call's query. Absent for chunks fetched via getById(). */
  score?: number;
  /** Structural conflict/supersession link to another chunk in this same result set. */
  relation?: Relation;
}

export interface RetrieveOptions {
  maxResults?: number;
  /** Connector ids to search. Defaults to every implemented connector. */
  enabledConnectors?: ConnectorId[];
}

interface MockDocument {
  id: string;
  connector: ConnectorId;
  title: string;
  url: string;
  content: string;
  /** userId -> permission level for this document */
  acl: Record<string, Exclude<PermissionLevel, "none">>;
  updatedAt: string;
  /** id of another MockDocument this one supersedes, if any */
  supersedes?: string;
}

const MOCK_CORPUS: MockDocument[] = [
  {
    id: "doc-1",
    connector: "google_drive",
    title: "Q3 Remote Work Policy",
    url: "https://drive.example.com/file/doc-1",
    content:
      "Employees may work remotely up to 3 days per week, subject to " +
      "manager approval. All remote work must be logged in the HR portal " +
      "by end of week. This policy supersedes the Q1 remote work guidance.",
    acl: { "user-1": "viewer", "user-2": "editor" },
    updatedAt: "2026-07-01",
    supersedes: "doc-2",
  },
  {
    id: "doc-2",
    connector: "google_drive",
    title: "Q1 Remote Work Guidance (Legacy)",
    url: "https://drive.example.com/file/doc-2",
    content:
      "Employees may work remotely up to 2 days per week. This document " +
      "is retained for historical reference.",
    acl: { "user-1": "viewer" },
    updatedAt: "2026-01-15",
  },
  {
    id: "doc-3",
    connector: "google_drive",
    title: "Engineering On-Call Runbook",
    url: "https://drive.example.com/file/doc-3",
    content:
      "The on-call engineer is responsible for triaging P1/P2 incidents " +
      "within 15 minutes of page. Escalation path: on-call -> team lead -> " +
      "eng director.",
    acl: { "user-2": "owner" },
    updatedAt: "2026-06-10",
  },
  {
    id: "doc-4",
    connector: "google_drive",
    title: "Company Expense Reimbursement Policy",
    url: "https://drive.example.com/file/doc-4",
    content:
      "Expenses under $50 do not require pre-approval. Expenses over $50 " +
      "require manager sign-off before submission. Reimbursements are " +
      "processed within 10 business days.",
    acl: { "user-1": "viewer", "user-2": "viewer" },
    updatedAt: "2026-05-20",
  },
  {
    id: "slack-1",
    connector: "slack",
    title: "#hr-announcements",
    url: "https://slack.example.com/channel/hr-announcements/p1",
    content:
      "Reminder: as of this quarter, hybrid folks can work remote up to 3 " +
      "days a week (up from 2). Same manager-approval process as before — " +
      "log it in the HR portal like usual.",
    acl: { "user-1": "viewer" },
    updatedAt: "2026-07-02",
  },
  {
    id: "slack-2",
    connector: "slack",
    title: "#eng-oncall",
    url: "https://slack.example.com/channel/eng-oncall/p1",
    content:
      "Heads up — we've tightened on-call response as of last sprint: page " +
      "team lead directly if there's no response within 10 minutes, not 15. " +
      "Same escalation chain otherwise: on-call -> team lead -> eng director.",
    acl: { "user-2": "owner" },
    updatedAt: "2026-08-01",
  },
  {
    id: "slack-3",
    connector: "slack",
    title: "#finance-ops",
    url: "https://slack.example.com/channel/finance-ops/p1",
    content:
      "FYI for anyone submitting expenses: the $50 pre-approval threshold " +
      "hasn't changed. Manager sign-off is still required above that, " +
      "reimbursement turnaround is still ~10 business days.",
    acl: { "user-1": "viewer", "user-2": "viewer" },
    updatedAt: "2026-05-22",
  },
];

const DOCS_BY_ID = new Map(MOCK_CORPUS.map((doc) => [doc.id, doc]));

// Filtered out of scoring so a stopword shared by every document (e.g.
// "the") can't inflate a term-match count into a false tie between
// otherwise unrelated documents.
const STOPWORDS = new Set([
  "a", "an", "the", "is", "are", "do", "does", "of", "to", "for", "in", "on", "at",
  "how", "what", "whats", "what's", "many", "can", "i", "my",
]);

function scoreRelevance(query: string, doc: MockDocument): number {
  const terms = query
    .toLowerCase()
    .replace(/[^a-z0-9\s'-]/g, "")
    .split(/\s+/)
    .filter((term) => term && !STOPWORDS.has(term));
  const haystack = (doc.title + " " + doc.content).toLowerCase();
  return terms.reduce((score, term) => score + (haystack.includes(term) ? 1 : 0), 0);
}

function snippetFor(query: string, doc: MockDocument): string {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  const lower = doc.content.toLowerCase();
  const hitIndex = terms.map((t) => lower.indexOf(t)).find((i) => i >= 0);
  const start = Math.max(0, (hitIndex ?? 0) - 40);
  return doc.content.slice(start, start + 160).trim() + "...";
}

function genericSnippet(doc: MockDocument): string {
  return doc.content.slice(0, 160).trim() + "...";
}

interface Candidate {
  doc: MockDocument;
  permissionLevel: PermissionLevel;
  score?: number;
}

/**
 * Builds SearchChunks for a set of already permission-checked candidates,
 * then cross-links supersession relationships between them. A relation is
 * only attached when BOTH ends independently appear in this same returned
 * set — the conservative rule that guarantees no metadata leak, since a
 * title is only ever surfaced via a relation badge if that title's own
 * chunk already passed its own permission check for this call.
 */
function buildChunks(candidates: Candidate[], query?: string): SearchChunk[] {
  const chunks: SearchChunk[] = candidates.map(({ doc, permissionLevel, score }) => ({
    id: doc.id,
    connector: doc.connector,
    title: doc.title,
    url: doc.url,
    snippet: query ? snippetFor(query, doc) : genericSnippet(doc),
    content: doc.content,
    permissionLevel,
    score,
  }));

  const byId = new Map(chunks.map((c) => [c.id, c]));
  for (const chunk of chunks) {
    const supersedesId = DOCS_BY_ID.get(chunk.id)?.supersedes;
    const target = supersedesId ? byId.get(supersedesId) : undefined;
    if (supersedesId && target) {
      chunk.relation = { type: "supersedes", targetId: target.id, targetTitle: target.title };
      target.relation = { type: "superseded_by", targetId: chunk.id, targetTitle: chunk.title };
    }
  }

  return chunks;
}

function connectorFilter(enabledConnectors?: ConnectorId[]) {
  const enabled = new Set(enabledConnectors ?? IMPLEMENTED_CONNECTOR_IDS);
  return (doc: MockDocument) => enabled.has(doc.connector);
}

/**
 * Retrieves documents relevant to `query` from the enabled connectors,
 * filtered to what `userId` is permitted to see. Permission filtering
 * happens before ranking/truncation per RULES.md rule 2 — a document the
 * user can't access is dropped, never returned with permissionLevel "none".
 * A disabled connector is filtered out even earlier, before permission
 * checks even run, so it behaves like it isn't connected at all.
 */
export function retrieve(
  query: string,
  userId: string,
  options: RetrieveOptions = {}
): SearchChunk[] {
  const maxResults = options.maxResults ?? 10;
  const inEnabledConnector = connectorFilter(options.enabledConnectors);

  const permitted = MOCK_CORPUS.filter(inEnabledConnector)
    .map((doc) => ({
      doc,
      permissionLevel: (doc.acl[userId] ?? "none") as PermissionLevel,
    }))
    .filter(({ permissionLevel }) => permissionLevel !== "none");

  const scored = permitted
    .map(({ doc, permissionLevel }) => ({
      doc,
      permissionLevel,
      score: scoreRelevance(query, doc),
    }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
    .slice(0, maxResults);

  return buildChunks(scored, query);
}

/**
 * Looks up specific documents by id, applying the exact same connector and
 * ACL filters as retrieve(). Used to re-verify chunks cited earlier in a
 * conversation before letting the answerer draw on them again this turn:
 * permission (and connector-enabled state) is re-checked against the
 * CURRENT userId/enabledConnectors on every call, so a client that tampers
 * with its own conversation history just gets nothing back for an id it
 * isn't permitted to see, or whose connector has since been disabled —
 * never a leak.
 */
export function getById(
  ids: string[],
  userId: string,
  enabledConnectors?: ConnectorId[]
): SearchChunk[] {
  const inEnabledConnector = connectorFilter(enabledConnectors);

  const candidates: Candidate[] = ids
    .map((id) => DOCS_BY_ID.get(id))
    .filter((doc): doc is MockDocument => doc !== undefined)
    .filter(inEnabledConnector)
    .map((doc) => ({ doc, permissionLevel: (doc.acl[userId] ?? "none") as PermissionLevel }))
    .filter(({ permissionLevel }) => permissionLevel !== "none");

  return buildChunks(candidates);
}
