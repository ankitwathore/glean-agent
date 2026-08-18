// Implements skills/retrieve-from-drive/SKILL.md and the
// tools/google-drive-search.yaml contract.
//
// Backed by mock data (no live Drive credentials configured for this
// submission). The output shape and permission-filtering behavior match
// what a real Drive API-backed implementation would return, so swapping
// this out later requires no change to the interface below.

export type PermissionLevel = "owner" | "editor" | "viewer" | "none";

export interface DriveChunk {
  id: string;
  title: string;
  url: string;
  snippet: string;
  content: string;
  permissionLevel: PermissionLevel;
}

export interface RetrieveOptions {
  maxResults?: number;
}

interface MockDocument {
  id: string;
  title: string;
  url: string;
  content: string;
  /** userId -> permission level for this document */
  acl: Record<string, Exclude<PermissionLevel, "none">>;
  updatedAt: string;
}

const MOCK_DRIVE: MockDocument[] = [
  {
    id: "doc-1",
    title: "Q3 Remote Work Policy",
    url: "https://drive.example.com/file/doc-1",
    content:
      "Employees may work remotely up to 3 days per week, subject to " +
      "manager approval. All remote work must be logged in the HR portal " +
      "by end of week. This policy supersedes the Q1 remote work guidance.",
    acl: { "user-1": "viewer", "user-2": "editor" },
    updatedAt: "2026-07-01",
  },
  {
    id: "doc-2",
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
    title: "Company Expense Reimbursement Policy",
    url: "https://drive.example.com/file/doc-4",
    content:
      "Expenses under $50 do not require pre-approval. Expenses over $50 " +
      "require manager sign-off before submission. Reimbursements are " +
      "processed within 10 business days.",
    acl: { "user-1": "viewer", "user-2": "viewer" },
    updatedAt: "2026-05-20",
  },
];

function scoreRelevance(query: string, doc: MockDocument): number {
  const q = query.toLowerCase();
  const terms = q.split(/\s+/).filter(Boolean);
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

/**
 * Retrieves documents relevant to `query`, filtered to what `userId` is
 * permitted to see. Permission filtering happens before ranking/truncation
 * per RULES.md rule 2 — a document the user can't access is dropped, never
 * returned with permissionLevel "none".
 */
export function retrieve(
  query: string,
  userId: string,
  options: RetrieveOptions = {}
): DriveChunk[] {
  const maxResults = options.maxResults ?? 10;

  const permitted = MOCK_DRIVE.map((doc) => ({
    doc,
    permissionLevel: (doc.acl[userId] ?? "none") as PermissionLevel,
  })).filter(({ permissionLevel }) => permissionLevel !== "none");

  const scored = permitted
    .map(({ doc, permissionLevel }) => ({
      doc,
      permissionLevel,
      score: scoreRelevance(query, doc),
    }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, maxResults);

  return scored.map(({ doc, permissionLevel }) => ({
    id: doc.id,
    title: doc.title,
    url: doc.url,
    snippet: snippetFor(query, doc),
    content: doc.content,
    permissionLevel,
  }));
}
