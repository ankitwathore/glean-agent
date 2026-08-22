import { useEffect, useState } from "react";
import Head from "next/head";
import Link from "next/link";
import { BrandMark } from "../components/BrandMark";
import { CONNECTORS, IMPLEMENTED_CONNECTOR_IDS, type ConnectorId } from "../src/connectors";
import { getEnabledConnectors, setEnabledConnectors } from "../src/connectorPrefs";

export default function Connectors() {
  const [enabled, setEnabled] = useState<Set<ConnectorId>>(new Set(IMPLEMENTED_CONNECTOR_IDS));
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setEnabled(new Set(getEnabledConnectors()));
    setLoaded(true);
  }, []);

  function toggle(id: ConnectorId) {
    setEnabled((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      setEnabledConnectors(Array.from(next));
      return next;
    });
  }

  const enabledCount = enabled.size;

  return (
    <>
      <Head>
        <title>glean — connectors</title>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </Head>
      <main>
        <header>
          <Link href="/" className="brand">
            <BrandMark className="brand-mark" />
            <span className="brand-name">glean</span>
          </Link>
          <Link href="/" className="back-link">
            ← Back to search
          </Link>
        </header>

        <div className="page-head">
          <h1>Connectors</h1>
          <p>
            Turn a source on to include it in search results.{" "}
            <strong>
              {enabledCount} of {IMPLEMENTED_CONNECTOR_IDS.length}
            </strong>{" "}
            available connectors are on.
          </p>
        </div>

        <div className="connector-grid">
          {CONNECTORS.map((c) => {
            const isOn = enabled.has(c.id);
            return (
              <div key={c.id} className={c.implemented ? "connector-card" : "connector-card disabled"}>
                <div className="connector-head">
                  <span
                    className="connector-badge"
                    style={c.implemented ? { background: c.color } : undefined}
                    aria-hidden="true"
                  >
                    {c.name.charAt(0)}
                  </span>
                  <div className="connector-titles">
                    <span className="connector-name">{c.name}</span>
                    <span className="connector-category">{c.category}</span>
                  </div>
                  {c.implemented ? (
                    <button
                      type="button"
                      role="switch"
                      aria-checked={isOn}
                      aria-label={`${isOn ? "Turn off" : "Turn on"} ${c.name}`}
                      className={isOn ? "connector-toggle on" : "connector-toggle"}
                      onClick={() => toggle(c.id)}
                      disabled={!loaded}
                    >
                      <span className="toggle-thumb" />
                    </button>
                  ) : (
                    <span className="coming-soon-badge">Coming soon</span>
                  )}
                </div>

                <p className="connector-desc">{c.description}</p>

                {c.implemented ? (
                  <span className={isOn ? "connector-status on" : "connector-status"}>
                    {isOn ? "Connected" : "Not connected"}
                  </span>
                ) : (
                  <span className="connector-status muted">Requires OAuth — not available in this demo</span>
                )}
              </div>
            );
          })}
        </div>
      </main>

      <style jsx global>{`
        main {
          max-width: 860px;
          margin: 0 auto;
          padding: 56px 24px 80px;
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
          text-decoration: none;
          color: var(--ink);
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

        .back-link {
          font-size: 0.85rem;
          font-weight: 600;
          color: var(--ink-soft);
          text-decoration: none;
        }

        .back-link:hover {
          color: var(--accent-ink);
        }

        .page-head {
          margin-top: 36px;
        }

        .page-head h1 {
          margin: 0;
          font-family: var(--font-display);
          font-weight: 800;
          font-size: 1.7rem;
          letter-spacing: -0.01em;
        }

        .page-head p {
          margin: 8px 0 0;
          color: var(--ink-soft);
          font-size: 0.95rem;
        }

        .page-head strong {
          color: var(--ink);
        }

        .connector-grid {
          margin-top: 28px;
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(250px, 1fr));
          gap: 14px;
        }

        .connector-card {
          background: var(--surface);
          border: 1px solid var(--line);
          border-radius: var(--radius);
          padding: 16px;
          box-shadow: var(--shadow-sm);
        }

        .connector-card.disabled {
          opacity: 0.72;
        }

        .connector-head {
          display: flex;
          align-items: center;
          gap: 10px;
        }

        .connector-badge {
          width: 34px;
          height: 34px;
          border-radius: 10px;
          background: var(--line-strong);
          color: #ffffff;
          font-family: var(--font-display);
          font-weight: 800;
          font-size: 0.95rem;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }

        .connector-titles {
          display: flex;
          flex-direction: column;
          flex: 1;
          min-width: 0;
        }

        .connector-name {
          font-weight: 700;
          font-size: 0.95rem;
          color: var(--ink);
          line-height: 1.25;
        }

        .connector-category {
          font-family: var(--font-mono);
          font-size: 0.68rem;
          letter-spacing: 0.04em;
          text-transform: uppercase;
          color: var(--ink-faint);
        }

        .coming-soon-badge {
          margin-left: auto;
          font-family: var(--font-mono);
          font-size: 0.66rem;
          letter-spacing: 0.03em;
          color: var(--ink-faint);
          background: var(--bg);
          border: 1px solid var(--line-strong);
          border-radius: 999px;
          padding: 3px 9px;
          flex-shrink: 0;
        }

        .connector-toggle {
          margin-left: auto;
          appearance: none;
          border: none;
          width: 38px;
          height: 22px;
          border-radius: 999px;
          background: var(--line-strong);
          cursor: pointer;
          flex-shrink: 0;
          padding: 2px;
          display: flex;
          align-items: center;
          transition: background 0.15s ease;
        }

        .connector-toggle:disabled {
          cursor: default;
          opacity: 0.6;
        }

        .connector-toggle.on {
          background: linear-gradient(135deg, var(--accent), var(--accent-2));
        }

        .toggle-thumb {
          width: 18px;
          height: 18px;
          border-radius: 50%;
          background: #ffffff;
          box-shadow: 0 1px 2px rgba(0, 0, 0, 0.25);
          transform: translateX(0);
          transition: transform 0.15s ease;
        }

        .connector-toggle.on .toggle-thumb {
          transform: translateX(16px);
        }

        .connector-desc {
          margin: 12px 0 0;
          font-size: 0.85rem;
          color: var(--ink-soft);
          line-height: 1.5;
        }

        .connector-status {
          display: inline-block;
          margin-top: 12px;
          font-family: var(--font-mono);
          font-size: 0.68rem;
          letter-spacing: 0.03em;
          color: var(--ink-faint);
          border: 1px solid var(--line-strong);
          border-radius: 999px;
          padding: 3px 10px;
        }

        .connector-status.on {
          color: var(--verified);
          background: var(--verified-soft);
          border-color: var(--verified);
        }

        .connector-status.muted {
          border: none;
          padding: 0;
          font-size: 0.72rem;
        }
      `}</style>
    </>
  );
}
