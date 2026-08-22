// Client-only helper for reading/writing which connectors are enabled.
// There's no server-side session store (see src/index.ts's notes on why —
// same Vercel-serverless-statelessness reasoning as conversation history),
// so this is deliberately just a localStorage-backed preference, sent by
// the client as the `connectors` field on every /api/query request.

import { IMPLEMENTED_CONNECTOR_IDS, isConnectorId, type ConnectorId } from "./connectors";

const STORAGE_KEY = "glean.enabledConnectors";

export function getEnabledConnectors(): ConnectorId[] {
  if (typeof window === "undefined") return IMPLEMENTED_CONNECTOR_IDS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return IMPLEMENTED_CONNECTOR_IDS;
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return IMPLEMENTED_CONNECTOR_IDS;
    return parsed.filter((id): id is ConnectorId => typeof id === "string" && isConnectorId(id));
  } catch {
    return IMPLEMENTED_CONNECTOR_IDS;
  }
}

export function setEnabledConnectors(ids: ConnectorId[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // Private-mode/quota-exhausted localStorage — the in-memory state for
    // this session still works, it just won't persist across reloads.
  }
}
