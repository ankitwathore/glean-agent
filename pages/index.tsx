import { useRef, useState } from "react";
import type { FormEvent } from "react";
import Head from "next/head";

interface Citation {
  sourceId: string;
  title: string;
  url: string;
  snippet: string;
}

interface QueryResult {
  answer: string;
  citations: Citation[];
  permissionsChecked: true;
}

interface MockUser {
  id: string;
  label: string;
  access: string;
}

const USERS: MockUser[] = [
  { id: "user-1", label: "User 1", access: "Viewer — remote work policy & expense policy" },
  { id: "user-2", label: "User 2", access: "Editor/Owner — remote work policy & on-call runbook" },
];

const EXAMPLE_QUERIES = [
  "How many days can I work remotely?",
  "What's the on-call escalation path?",
  "What's the expense approval threshold?",
];

function safeJsonParse(raw: string): { error?: string } & Partial<QueryResult> {
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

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

export default function Home() {
  const [query, setQuery] = useState("");
  const [userId, setUserId] = useState(USERS[0].id);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<QueryResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [highlighted, setHighlighted] = useState<number | null>(null);
  const sourceRefs = useRef<Record<number, HTMLDivElement | null>>({});

  const activeUser = USERS.find((u) => u.id === userId) ?? USERS[0];

  async function runQuery(q: string, uid: string) {
    if (!q.trim()) return;
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetch("/api/query", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: q, userId: uid }),
      });
      const raw = await res.text();
      const body = raw ? safeJsonParse(raw) : null;
      if (!res.ok) {
        throw new Error(body?.error ?? `Request failed (${res.status})`);
      }
      if (!body) throw new Error("Received an empty response from the server.");
      setResult(body as QueryResult);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    runQuery(query, userId);
  }

  function switchUser(uid: string) {
    setUserId(uid);
    if (result || error) runQuery(query, uid);
  }

  function jumpToSource(n: number) {
    sourceRefs.current[n]?.scrollIntoView({ behavior: "smooth", block: "center" });
    setHighlighted(n);
    window.setTimeout(() => setHighlighted((h) => (h === n ? null : h)), 1400);
  }

  const isRefusal = result !== null && result.citations.length === 0;
  const citeMap = result ? buildCitationMap(result.answer, result.citations) : new Map<number, Citation>();
  const citeEntries = Array.from(citeMap.entries());
  const answerParts = result ? splitAnswer(result.answer) : [];

  return (
    <>
      <Head>
        <title>glean — enterprise search</title>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </Head>
      <main>
        <header>
          <div className="brand">
            <span className="brand-mark" aria-hidden="true">
              ◆
            </span>
            <span className="brand-name">glean</span>
          </div>
          <div className="user-switch" role="group" aria-label="Query as">
            {USERS.map((u) => (
              <button
                key={u.id}
                type="button"
                className={u.id === userId ? "user-pill active" : "user-pill"}
                aria-pressed={u.id === userId}
                onClick={() => switchUser(u.id)}
              >
                {u.label}
              </button>
            ))}
          </div>
        </header>

        <p className="user-access">{activeUser.access}</p>

        <form className="search-form" onSubmit={handleSubmit}>
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Ask about a policy, runbook, or process…"
            aria-label="Search query"
          />
          <button type="submit" disabled={loading || !query.trim()}>
            {loading ? "Searching…" : "Search"}
          </button>
        </form>

        {!result && !loading && !error && (
          <div className="examples">
            <span className="examples-label">Try asking</span>
            <div className="examples-list">
              {EXAMPLE_QUERIES.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => {
                    setQuery(q);
                    runQuery(q, userId);
                  }}
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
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
            <strong>Couldn&rsquo;t complete that search.</strong> {error}
          </div>
        )}

        {result && isRefusal && (
          <div className="refusal" role="status">
            <span className="refusal-badge">No permitted source</span>
            <p>{result.answer}</p>
          </div>
        )}

        {result && !isRefusal && (
          <div className="answer-block" aria-live="polite">
            <span className="trust-badge">✓ permissions checked</span>
            <p className="answer-text">
              {answerParts.map((part, i) =>
                part.type === "text" ? (
                  <span key={i}>{part.value}</span>
                ) : citeMap.has(part.n) ? (
                  <button
                    key={i}
                    type="button"
                    className="cite-marker"
                    onClick={() => jumpToSource(part.n)}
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

            <div className="sources">
              <span className="sources-label">Sources ({citeEntries.length})</span>
              <div className="source-list">
                {citeEntries.map(([n, c]) => (
                  <div
                    key={c.sourceId}
                    ref={(el) => {
                      sourceRefs.current[n] = el;
                    }}
                    className={highlighted === n ? "source-card flash" : "source-card"}
                  >
                    <div className="source-head">
                      <span className="source-num">{n}</span>
                      <a href={c.url} target="_blank" rel="noreferrer">
                        {c.title}
                      </a>
                    </div>
                    <p className="source-snippet">{c.snippet}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </main>

      <style jsx>{`
        main {
          max-width: 720px;
          margin: 0 auto;
          padding: 56px 24px 120px;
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
          align-items: baseline;
          gap: 8px;
        }

        .brand-mark {
          color: var(--accent);
          font-size: 0.9rem;
        }

        .brand-name {
          font-family: var(--font-display);
          font-weight: 600;
          font-size: 1.4rem;
          letter-spacing: -0.01em;
        }

        .user-switch {
          display: inline-flex;
          gap: 4px;
          background: var(--surface);
          border: 1px solid var(--line);
          border-radius: 999px;
          padding: 3px;
        }

        .user-pill {
          appearance: none;
          border: none;
          background: transparent;
          color: var(--ink-soft);
          font-size: 0.82rem;
          font-weight: 500;
          padding: 6px 14px;
          border-radius: 999px;
          cursor: pointer;
          transition: background 0.15s ease, color 0.15s ease;
        }

        .user-pill:hover {
          color: var(--ink);
        }

        .user-pill.active {
          background: var(--ink);
          color: var(--bg);
        }

        .user-access {
          margin: 10px 2px 0;
          font-family: var(--font-mono);
          font-size: 0.78rem;
          color: var(--ink-faint);
        }

        .search-form {
          display: flex;
          gap: 10px;
          margin-top: 32px;
        }

        .search-form input {
          flex: 1;
          background: var(--surface-raised);
          border: 1.5px solid var(--line-strong);
          border-radius: var(--radius);
          padding: 14px 16px;
          font-size: 1rem;
          color: var(--ink);
        }

        .search-form input:focus {
          border-color: var(--accent);
        }

        .search-form input::placeholder {
          color: var(--ink-faint);
        }

        .search-form button {
          appearance: none;
          border: none;
          border-radius: var(--radius);
          background: var(--ink);
          color: var(--bg);
          font-weight: 600;
          font-size: 0.95rem;
          padding: 0 22px;
          cursor: pointer;
          transition: opacity 0.15s ease;
        }

        .search-form button:disabled {
          opacity: 0.45;
          cursor: default;
        }

        .search-form button:not(:disabled):hover {
          opacity: 0.85;
        }

        .examples {
          margin-top: 28px;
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
          color: var(--ink-soft);
          cursor: pointer;
          transition: border-color 0.15s ease, color 0.15s ease;
        }

        .examples-list button:hover {
          border-color: var(--accent);
          color: var(--ink);
        }

        .skeleton {
          margin-top: 32px;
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
          margin-top: 32px;
          background: var(--refuse-soft);
          border: 1px solid var(--refuse);
          color: var(--refuse);
          border-radius: var(--radius);
          padding: 14px 16px;
          font-size: 0.9rem;
        }

        .error-banner strong {
          color: var(--refuse);
        }

        .refusal {
          margin-top: 32px;
          background: var(--refuse-soft);
          border: 1px solid var(--refuse);
          border-radius: var(--radius);
          padding: 20px;
        }

        .refusal-badge {
          display: inline-block;
          font-family: var(--font-mono);
          font-size: 0.7rem;
          letter-spacing: 0.06em;
          text-transform: uppercase;
          color: var(--refuse);
          border: 1px solid var(--refuse);
          border-radius: 4px;
          padding: 3px 8px;
          margin-bottom: 10px;
        }

        .refusal p {
          margin: 0;
          color: var(--ink);
          line-height: 1.6;
        }

        .answer-block {
          margin-top: 36px;
        }

        .trust-badge {
          display: inline-block;
          font-family: var(--font-mono);
          font-size: 0.7rem;
          letter-spacing: 0.05em;
          color: var(--verified);
          background: var(--verified-soft);
          border-radius: 4px;
          padding: 3px 8px;
        }

        .answer-text {
          margin: 16px 0 0;
          font-size: 1.08rem;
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
          font-size: 0.68rem;
          font-weight: 600;
          color: var(--accent-ink);
          background: var(--accent-soft);
          border-radius: 4px;
          margin: 0 2px;
          transform: translateY(-4px);
          cursor: pointer;
          transition: background 0.15s ease;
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
          margin-top: 32px;
          border-top: 1px solid var(--line);
          padding-top: 20px;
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
          transition: background 0.4s ease, border-color 0.4s ease;
        }

        .source-card.flash {
          background: var(--accent-soft);
          border-color: var(--accent);
        }

        .source-head {
          display: flex;
          align-items: center;
          gap: 8px;
        }

        .source-num {
          font-family: var(--font-mono);
          font-size: 0.72rem;
          font-weight: 600;
          color: var(--accent-ink);
          background: var(--accent-soft);
          border-radius: 4px;
          width: 18px;
          height: 18px;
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

        .source-snippet {
          margin: 8px 0 0;
          font-size: 0.85rem;
          color: var(--ink-soft);
          line-height: 1.55;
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
