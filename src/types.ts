// Shared types between the server (src/*.ts) and the client (pages/index.tsx).
// Single source of truth so the citation/turn/response shapes can't drift
// between the two sides of the wire.

import type { ConnectorId } from "./connectors";

export interface Relation {
  type: "supersedes" | "superseded_by";
  targetId: string;
  targetTitle: string;
}

export interface Citation {
  sourceId: string;
  connector: ConnectorId;
  title: string;
  url: string;
  snippet: string;
  relation?: Relation;
}

/**
 * One turn in a conversation thread. `type`/`citations` are present only on
 * assistant turns; a user turn is just `{ role: "user", text }`.
 */
export interface Turn {
  role: "user" | "assistant";
  text: string;
  type?: "answer" | "clarify" | "refusal";
  citations?: Citation[];
}

export type AgentResponse =
  | { type: "answer"; answer: string; citations: Citation[]; permissionsChecked: true }
  | { type: "clarify"; question: string; permissionsChecked: true }
  | { type: "refusal"; answer: string; permissionsChecked: true };
