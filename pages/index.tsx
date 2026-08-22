import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import Head from "next/head";
import Link from "next/link";
import { BrandMark } from "../components/BrandMark";
import type { AgentResponse, Citation, Turn } from "../src/types";
import type { ConnectorId } from "../src/connectors";
import { CONNECTORS, IMPLEMENTED_CONNECTOR_IDS } from "../src/connectors";
import { getEnabledConnectors } from "../src/connectorPrefs";

// Single fixed identity — no user picker. The whole point of this product is
// permission-scoped results, but comparing users is a separate concern from
// the conversation UI; swap this for real auth later without touching the
// rest of this component.
const USER_ID = "user-1";

const CONNECTOR_BY_ID = new Map(CONNECTORS.map((c) => [c.id, c]));

const EXAMPLE_QUERIES = [
  "How many days can I work remotely?",
  "What's the on-call escalation path?",
  "What's the expense approval threshold?",
];

type AnswerPart = { type: "text"; value: string } | { type: "cite"; n: number };

function splitAnswer(text: string): AnswerPart[] {
  const parts: AnswerPart[] = [];
  const re = /\[(\d+)\]/g;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text)) !== null) {
    if (match.index > last) parts.push({ type: "text", value: text.slice(last, match.index) });
    parts.push({ type: "cite", n: parseInt(match[1], 10) });
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push({ type: "text", value: text.slice(last) });
  return parts;
}

/**
 * The API returns citations in ascending order of the [n] marker actually
 * used (see answerer.ts extractCitedIndices) — not reindexed to 1..k. So a
 * marker's own number, not its position in the array, is what maps it to a
 * citation.
 */
function buildCitationMap(answerText: string, citations: Citation[]): Map<number, Citation> {
  const markers = Array.from(
    new Set(Array.from(answerText.matchAll(/\[(\d+)\]/g), (m) => parseInt(m[1], 10)))
  ).sort((a, b) => a - b);
  const map = new Map<number, Citation>();
  markers.forEach((marker, i) => {
    if (citations[i]) map.set(marker, citations[i]);
  });
  return map;
}

type RawResponse = { error: string } | AgentResponse;

function safeJsonParse(raw: string): RawResponse | null {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function responseToTurn(res: AgentResponse): Turn {
  if (res.type === "answer") {
    return { role: "assistant", type: "answer", text: res.answer, citations: res.citations };
  }
  if (res.type === "clarify") {
    return { role: "assistant", type: "clarify", text: res.question };
  }
  return { role: "assistant", type: "refusal", text: res.answer };
}

export default function Home() {
  const [query, setQuery] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [highlighted, setHighlighted] = useState<string | null>(null);
  const [enabledConnectors, setEnabledConnectorsState] = useState<ConnectorId[]>(
    IMPLEMENTED_CONNECTOR_IDS
  );
  const sourceRefs = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    setEnabledConnectorsState(getEnabledConnectors());
  }, []);

  async function performRequest(text: string, historyForRequest: Turn[]) {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/query", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: text,
          userId: USER_ID,
          history: historyForRequest,
          connectors: enabledConnectors,
        }),
      });
      const raw = await res.text();
      const body = raw ? safeJsonParse(raw) : null;
      if (!res.ok) {
        const message = body && "error" in body ? body.error : `Request failed (${res.status})`;
        throw new Error(message);
      }
      if (!body || !("type" in body)) {
        throw new Error("Received an unexpected response from the server.");
      }
      setTurns((t) => [...t, responseToTurn(body)]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const text = query.trim();
    if (!text || loading || enabledConnectors.length === 0) return;
    const historyForRequest = turns;
    setTurns((t) => [...t, { role: "user", text }]);
    setQuery("");
    performRequest(text, historyForRequest);
  }

  function handleExampleClick(q: string) {
    if (loading || enabledConnectors.length === 0) return;
    const historyForRequest = turns;
    setTurns((t) => [...t, { role: "user", text: q }]);
    performRequest(q, historyForRequest);
  }

  function handleRetry() {
    const last = turns[turns.length - 1];
    if (!last || last.role !== "user") return;
    performRequest(last.text, turns.slice(0, -1));
  }

  function resetConversation() {
    setTurns([]);
    setError(null);
    setQuery("");
  }

  function jumpToSource(turnIndex: number, n: number) {
    const key = `${turnIndex}-${n}`;
    sourceRefs.current[key]?.scrollIntoView({ behavior: "smooth", block: "center" });
    setHighlighted(key);
    window.setTimeout(() => setHighlighted((h) => (h === key ? null : h)), 1400);
  }

  function renderAnswerBody(turn: Turn, turnIndex: number) {
    const citations = turn.citations ?? [];
    const citeMap = buildCitationMap(turn.text, citations);
    const citeEntries = Array.from(citeMap.entries());
    const sourceIdToMarker = new Map(citeEntries.map(([n, c]) => [c.sourceId, n]));
    const parts = splitAnswer(turn.text);

    return (
      <>
        <span className="trust-badge">✓ permissions checked</span>
        <p className="answer-text">
          {parts.map((part, i) =>
            part.type === "text" ? (
              <span key={i}>{part.value}</span>
            ) : citeMap.has(part.n) ? (
              <button
                key={i}
                type="button"
                className="cite-marker"
                onClick={() => jumpToSource(turnIndex, part.n)}
                aria-label={`Jump to source ${part.n}`}
              >
                {part.n}
              </button>
            ) : (
              <span key={i} className="cite-marker orphan">
                {part.n}
              </span>
            )
          )}
        </p>

        {citeEntries.length > 0 && (
          <div className="sources">
            <span className="sources-label">Sources ({citeEntries.length})</span>
            <div className="source-list">
              {citeEntries.map(([n, c]) => {
                const targetMarker = c.relation ? sourceIdToMarker.get(c.relation.targetId) : undefined;
                const relationLabel = c.relation?.type === "supersedes" ? "Supersedes" : "Superseded by";
                const key = `${turnIndex}-${n}`;
                return (
                  <div
                    key={c.sourceId}
                    ref={(el) => {
                      sourceRefs.current[key] = el;
                    }}
                    className={highlighted === key ? "source-card flash" : "source-card"}
                  >
                    <div className="source-head">
                      <span className="source-num">{n}</span>
                      <span
                        className="source-connector"
                        style={{ background: CONNECTOR_BY_ID.get(c.connector)?.color }}
                        title={CONNECTOR_BY_ID.get(c.connector)?.name}
                      >
                        {(CONNECTOR_BY_ID.get(c.connector)?.name ?? c.connector).charAt(0)}
                      </span>
                      <a href={c.url} target="_blank" rel="noreferrer">
                        {c.title}
                      </a>
                      {c.relation &&
                        (targetMarker ? (
                          <button
                            type="button"
                            className="relation-badge linkable"
                            onClick={() => jumpToSource(turnIndex, targetMarker)}
                          >
                            {relationLabel} [{targetMarker}]
                          </button>
                        ) : (
                          <span className="relation-badge">
                            {relationLabel} &ldquo;{c.relation.targetTitle}&rdquo;
                          </span>
                        ))}
                    </div>
                    <p className="source-snippet">{c.snippet}</p>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </>
    );
  }

  return (
    <>
      <Head>
        <title>glean — enterprise search</title>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </Head>
      <main>
        <header>
          <div className="brand">
            <BrandMark className="brand-mark" />
            <span className="brand-name">glean</span>
          </div>
          <div className="header-actions">
            <Link href="/connectors" className="connectors-link">
              <span
                className={enabledConnectors.length > 0 ? "connectors-dot" : "connectors-dot off"}
                aria-hidden="true"
              />
              {enabledConnectors.length}/{IMPLEMENTED_CONNECTOR_IDS.length} connectors
            </Link>
            {turns.length > 0 && (
              <button type="button" className="reset-btn" onClick={resetConversation}>
                New conversation
              </button>
            )}
          </div>
        </header>

        <div className="thread" aria-live="polite">
          {turns.length === 0 && !loading && (
            <div className="examples">
              <span className="examples-label">Try asking</span>
              <div className="examples-list">
                {EXAMPLE_QUERIES.map((q) => (
                  <button key={q} type="button" onClick={() => handleExampleClick(q)}>
                    {q}
                  </button>
                ))}
              </div>
            </div>
          )}

          {turns.map((turn, i) =>
            turn.role === "user" ? (
              <div className="turn turn-user" key={i}>
                <span className="turn-label">You asked</span>
                <p className="turn-question">{turn.text}</p>
              </div>
            ) : (
              <div className="turn turn-assistant" key={i}>
                {turn.type === "answer" && renderAnswerBody(turn, i)}
                {turn.type === "clarify" && (
                  <div className="clarify" role="status">
                    <span className="clarify-badge">Needs clarification</span>
                    <p>{turn.text}</p>
                  </div>
                )}
                {turn.type === "refusal" && (
                  <div className="refusal" role="status">
                    <span className="refusal-badge">No permitted source</span>
                    <p>{turn.text}</p>
                  </div>
                )}
              </div>
            )
          )}

          {loading && (
            <div className="skeleton" aria-live="polite" aria-busy="true">
              <span className="sr-only">Searching…</span>
              <div className="skeleton-line w90" />
              <div className="skeleton-line w70" />
              <div className="skeleton-line w80" />
            </div>
          )}

          {error && (
            <div className="error-banner" role="alert">
              <div>
                <strong>Couldn&rsquo;t complete that search.</strong> {error}
              </div>
              <button type="button" className="retry-btn" onClick={handleRetry}>
                Retry
              </button>
            </div>
          )}
        </div>

        {enabledConnectors.length === 0 && (
          <p className="no-connectors-notice">
            No connectors are turned on, so there&rsquo;s nothing to search yet.{" "}
            <Link href="/connectors">Turn one on</Link>.
          </p>
        )}

        <form className="composer" onSubmit={handleSubmit}>
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={turns.length === 0 ? "Ask about a policy, runbook, or process…" : "Ask a follow-up…"}
            aria-label="Search query"
            disabled={enabledConnectors.length === 0}
          />
          <button type="submit" disabled={loading || !query.trim() || enabledConnectors.length === 0}>
            {loading ? "Searching…" : "Search"}
          </button>
        </form>
      </main>

      <style jsx global>{`
        main {
          max-width: 720px;
          margin: 0 auto;
          padding: 56px 24px 24px;
          min-height: 100vh;
          display: flex;
          flex-direction: column;
        }

        header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 16px;
          flex-wrap: wrap;
        }

        .brand {
          display: flex;
          align-items: center;
          gap: 10px;
        }

        .brand-mark {
          flex-shrink: 0;
        }

        .brand-name {
          font-family: var(--font-display);
          font-weight: 800;
          font-size: 1.4rem;
          letter-spacing: -0.02em;
        }

        .header-actions {
          display: flex;
          align-items: center;
          gap: 10px;
        }

        .connectors-link {
          display: inline-flex;
          align-items: center;
          gap: 7px;
          background: var(--surface);
          border: 1px solid var(--line-strong);
          border-radius: 999px;
          color: var(--ink-soft);
          font-size: 0.78rem;
          font-weight: 600;
          padding: 6px 14px;
          text-decoration: none;
          box-shadow: var(--shadow-sm);
          transition: border-color 0.15s ease, color 0.15s ease, box-shadow 0.15s ease;
        }

        .connectors-link:hover {
          border-color: var(--accent);
          color: var(--ink);
          box-shadow: var(--shadow-md);
        }

        .connectors-dot {
          width: 7px;
          height: 7px;
          border-radius: 999px;
          background: var(--verified);
          flex-shrink: 0;
        }

        .connectors-dot.off {
          background: var(--attention);
        }

        .no-connectors-notice {
          margin: 0 0 12px;
          font-size: 0.85rem;
          color: var(--attention);
        }

        .no-connectors-notice a {
          color: var(--accent-ink);
          font-weight: 600;
        }

        .reset-btn {
          appearance: none;
          background: var(--surface);
          border: 1px solid var(--line-strong);
          border-radius: 999px;
          color: var(--ink-soft);
          font-size: 0.78rem;
          font-weight: 600;
          padding: 6px 14px;
          cursor: pointer;
          box-shadow: var(--shadow-sm);
          transition: border-color 0.15s ease, color 0.15s ease, box-shadow 0.15s ease;
        }

        .reset-btn:hover {
          border-color: var(--accent);
          color: var(--ink);
        }

        .thread {
          flex: 1;
          margin-top: 24px;
        }

        .turn {
          padding: 22px 0;
          border-bottom: 1px solid var(--line);
        }

        .turn:last-child {
          border-bottom: none;
        }

        .turn-user {
          padding-bottom: 10px;
          padding-left: 14px;
          border-left: 3px solid var(--accent);
        }

        .turn-label {
          display: block;
          font-family: var(--font-mono);
          font-size: 0.7rem;
          letter-spacing: 0.08em;
          text-transform: uppercase;
          color: var(--ink-faint);
          margin-bottom: 6px;
        }

        .turn-question {
          margin: 0;
          font-family: var(--font-display);
          font-size: 1.1rem;
          font-weight: 700;
          letter-spacing: -0.01em;
          color: var(--ink);
        }

        .examples {
          padding: 8px 0 28px;
        }

        .examples-label {
          display: block;
          font-family: var(--font-mono);
          font-size: 0.72rem;
          letter-spacing: 0.08em;
          text-transform: uppercase;
          color: var(--ink-faint);
          margin-bottom: 10px;
        }

        .examples-list {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
        }

        .examples-list button {
          appearance: none;
          background: var(--surface);
          border: 1px solid var(--line);
          border-radius: 999px;
          padding: 8px 14px;
          font-size: 0.85rem;
          font-weight: 500;
          color: var(--ink-soft);
          cursor: pointer;
          box-shadow: var(--shadow-sm);
          transition: border-color 0.15s ease, color 0.15s ease, box-shadow 0.15s ease;
        }

        .examples-list button:hover {
          border-color: var(--accent);
          color: var(--ink);
          box-shadow: var(--shadow-md);
        }

        .skeleton {
          padding: 22px 0;
          display: flex;
          flex-direction: column;
          gap: 12px;
        }

        .skeleton-line {
          height: 14px;
          border-radius: 4px;
          background: linear-gradient(90deg, var(--surface) 25%, var(--line) 50%, var(--surface) 75%);
          background-size: 200% 100%;
          animation: shimmer 1.4s ease infinite;
        }

        .w90 {
          width: 90%;
        }
        .w70 {
          width: 70%;
        }
        .w80 {
          width: 80%;
        }

        @keyframes shimmer {
          0% {
            background-position: 200% 0;
          }
          100% {
            background-position: -200% 0;
          }
        }

        .error-banner {
          margin: 22px 0;
          background: var(--refuse-soft);
          border: 1px solid var(--refuse);
          color: var(--refuse);
          border-radius: var(--radius);
          padding: 14px 16px;
          font-size: 0.9rem;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 14px;
        }

        .error-banner strong {
          color: var(--refuse);
        }

        .retry-btn {
          appearance: none;
          border: 1px solid var(--refuse);
          background: transparent;
          color: var(--refuse);
          border-radius: 999px;
          padding: 6px 14px;
          font-size: 0.82rem;
          font-weight: 600;
          cursor: pointer;
          flex-shrink: 0;
        }

        .retry-btn:hover {
          background: var(--refuse);
          color: var(--surface-raised);
        }

        .refusal,
        .clarify {
          background: var(--refuse-soft);
          border: 1px solid var(--refuse);
          border-radius: var(--radius);
          padding: 18px 20px;
          box-shadow: var(--shadow-sm);
        }

        .clarify {
          background: var(--attention-soft);
          border-color: var(--attention);
        }

        .refusal-badge,
        .clarify-badge {
          display: inline-block;
          font-family: var(--font-mono);
          font-size: 0.7rem;
          letter-spacing: 0.06em;
          text-transform: uppercase;
          color: var(--refuse);
          border: 1px solid var(--refuse);
          border-radius: 999px;
          padding: 3px 10px;
          margin-bottom: 10px;
        }

        .clarify-badge {
          color: var(--attention);
          border-color: var(--attention);
        }

        .refusal p,
        .clarify p {
          margin: 0;
          color: var(--ink);
          line-height: 1.6;
        }

        .trust-badge {
          display: inline-block;
          font-family: var(--font-mono);
          font-size: 0.7rem;
          font-weight: 600;
          letter-spacing: 0.05em;
          color: var(--verified);
          background: var(--verified-soft);
          border-radius: 999px;
          padding: 3px 10px;
        }

        .answer-text {
          margin: 14px 0 0;
          font-size: 1.05rem;
          line-height: 1.7;
          color: var(--ink);
        }

        .cite-marker {
          appearance: none;
          border: none;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          width: 18px;
          height: 18px;
          font-family: var(--font-mono);
          font-size: 0.66rem;
          font-weight: 700;
          color: var(--accent-ink);
          background: var(--accent-soft);
          border-radius: 999px;
          margin: 0 2px;
          transform: translateY(-4px);
          cursor: pointer;
          transition: background 0.15s ease, transform 0.15s ease;
        }

        .cite-marker:not(.orphan):hover {
          background: var(--accent);
          color: var(--surface-raised);
        }

        .cite-marker.orphan {
          cursor: default;
          opacity: 0.6;
        }

        .sources {
          margin-top: 24px;
          border-top: 1px solid var(--line);
          padding-top: 18px;
        }

        .sources-label {
          display: block;
          font-family: var(--font-mono);
          font-size: 0.72rem;
          letter-spacing: 0.08em;
          text-transform: uppercase;
          color: var(--ink-faint);
          margin-bottom: 12px;
        }

        .source-list {
          display: flex;
          flex-direction: column;
          gap: 10px;
        }

        .source-card {
          background: var(--surface);
          border: 1px solid var(--line);
          border-radius: var(--radius);
          padding: 14px 16px;
          box-shadow: var(--shadow-sm);
          transition: background 0.4s ease, border-color 0.4s ease, box-shadow 0.15s ease;
        }

        .source-card:hover {
          box-shadow: var(--shadow-md);
        }

        .source-card.flash {
          background: var(--accent-soft);
          border-color: var(--accent);
        }

        .source-head {
          display: flex;
          align-items: center;
          gap: 8px;
          flex-wrap: wrap;
        }

        .source-num {
          font-family: var(--font-mono);
          font-size: 0.72rem;
          font-weight: 700;
          color: var(--accent-ink);
          background: var(--accent-soft);
          border-radius: 999px;
          width: 18px;
          height: 18px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }

        .source-connector {
          font-family: var(--font-display);
          font-weight: 800;
          font-size: 0.62rem;
          color: #ffffff;
          background: var(--line-strong);
          border-radius: 6px;
          width: 16px;
          height: 16px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }

        .source-head a {
          font-weight: 600;
          font-size: 0.92rem;
          text-decoration: none;
        }

        .source-head a:hover {
          text-decoration: underline;
        }

        .relation-badge {
          appearance: none;
          border: 1px solid var(--verified);
          background: var(--verified-soft);
          color: var(--verified);
          font-family: var(--font-mono);
          font-size: 0.65rem;
          font-weight: 500;
          letter-spacing: 0.03em;
          border-radius: 999px;
          padding: 2px 9px;
          margin-left: auto;
        }

        button.relation-badge.linkable {
          cursor: pointer;
        }

        button.relation-badge.linkable:hover {
          background: var(--verified);
          color: var(--surface-raised);
        }

        .source-snippet {
          margin: 8px 0 0;
          font-size: 0.85rem;
          color: var(--ink-soft);
          line-height: 1.55;
        }

        .composer {
          display: flex;
          gap: 10px;
          position: sticky;
          bottom: 0;
          background: var(--bg);
          padding: 16px 0 24px;
          border-top: 1px solid var(--line);
          margin-top: 8px;
        }

        .composer input {
          flex: 1;
          background: var(--surface-raised);
          border: 1.5px solid var(--line-strong);
          border-radius: var(--radius);
          padding: 14px 16px;
          font-size: 1rem;
          color: var(--ink);
          box-shadow: var(--shadow-sm);
          transition: border-color 0.15s ease, box-shadow 0.15s ease;
        }

        .composer input:focus {
          border-color: var(--accent);
          box-shadow: var(--shadow-focus);
        }

        .composer input:disabled {
          opacity: 0.55;
          cursor: not-allowed;
        }

        .composer input::placeholder {
          color: var(--ink-faint);
        }

        .composer button {
          appearance: none;
          border: none;
          border-radius: var(--radius);
          background: linear-gradient(135deg, var(--accent), var(--accent-2));
          color: #ffffff;
          font-weight: 700;
          font-size: 0.95rem;
          padding: 0 24px;
          cursor: pointer;
          box-shadow: var(--shadow-md);
          transition: opacity 0.15s ease, transform 0.15s ease, box-shadow 0.15s ease;
        }

        .composer button:disabled {
          opacity: 0.4;
          box-shadow: none;
          cursor: default;
        }

        .composer button:not(:disabled):hover {
          transform: translateY(-1px);
          box-shadow: 0 6px 16px rgba(109, 74, 255, 0.28);
        }

        .sr-only {
          position: absolute;
          width: 1px;
          height: 1px;
          overflow: hidden;
          clip: rect(0 0 0 0);
          white-space: nowrap;
        }

        @media (prefers-reduced-motion: reduce) {
          .skeleton-line {
            animation: none;
          }
          .source-card {
            transition: none;
          }
        }
      `}</style>
    </>
  );
}
