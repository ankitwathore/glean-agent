import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { retrieve, getById } from "./retriever.ts";

describe("getById — permission re-check (RULES.md rule 2)", () => {
  test("returns a chunk the user is permitted to see", () => {
    const [chunk] = getById(["doc-3"], "user-2");
    assert.equal(chunk?.id, "doc-3");
  });

  test("never returns a chunk the user is NOT permitted to see, even if requested by id", () => {
    // user-1 has no ACL entry at all for doc-3 (the on-call runbook).
    const chunks = getById(["doc-3"], "user-1");
    assert.deepEqual(chunks, []);
  });

  test("filters a mixed batch down to only the permitted ids", () => {
    // user-1: viewer on doc-1/doc-2/doc-4, no access to doc-3.
    const chunks = getById(["doc-1", "doc-2", "doc-3", "doc-4"], "user-1");
    const ids = chunks.map((c) => c.id).sort();
    assert.deepEqual(ids, ["doc-1", "doc-2", "doc-4"]);
  });

  test("a tampered/unknown id is simply dropped, not surfaced as an error", () => {
    const chunks = getById(["doc-1", "not-a-real-id"], "user-1");
    assert.deepEqual(
      chunks.map((c) => c.id),
      ["doc-1"]
    );
  });

  test("an empty id list returns an empty array", () => {
    assert.deepEqual(getById([], "user-1"), []);
  });
});

describe("supersession relation cross-linking", () => {
  test("both ends get reciprocal relation fields when both are in the same result set", () => {
    const [doc1, doc2] = getById(["doc-1", "doc-2"], "user-1");
    assert.deepEqual(doc1.relation, { type: "supersedes", targetId: "doc-2", targetTitle: doc2.title });
    assert.deepEqual(doc2.relation, {
      type: "superseded_by",
      targetId: "doc-1",
      targetTitle: doc1.title,
    });
  });

  test("no relation is attached when only one end of the pair is in the result set", () => {
    const [doc1] = getById(["doc-1"], "user-1");
    assert.equal(doc1.relation, undefined);
  });

  test("a document with no supersession relationship never gets a relation field", () => {
    const [doc4] = getById(["doc-4"], "user-1");
    assert.equal(doc4.relation, undefined);
  });

  test("retrieve() also cross-links relations when a query surfaces both related docs", () => {
    const chunks = retrieve("remote work policy", "user-1");
    const doc1 = chunks.find((c) => c.id === "doc-1");
    const doc2 = chunks.find((c) => c.id === "doc-2");
    assert.ok(doc1 && doc2, "expected both doc-1 and doc-2 to match a remote-work query");
    assert.equal(doc1!.relation?.type, "supersedes");
    assert.equal(doc2!.relation?.type, "superseded_by");
  });
});

describe("retrieve() — existing permission-filter behavior (regression guard)", () => {
  test("never returns a document the user has no ACL entry for", () => {
    const chunks = retrieve("on-call escalation", "user-1");
    assert.deepEqual(chunks, []);
  });

  test("scores and returns permitted matches", () => {
    const chunks = retrieve("on-call escalation", "user-2");
    assert.ok(chunks.some((c) => c.id === "doc-3"));
  });
});

describe("connector filtering", () => {
  // user-2 has permitted, on-call-relevant content in both connectors:
  // doc-3 (Drive) and slack-2 (Slack) — a deliberate cross-connector
  // conflict fixture (Drive says 15 min, Slack says 10).
  test("defaults to every implemented connector when none is specified", () => {
    const ids = retrieve("on-call escalation", "user-2")
      .map((c) => c.id)
      .sort();
    assert.deepEqual(ids, ["doc-3", "slack-2"]);
  });

  test("a disabled connector's documents are excluded from retrieve()", () => {
    const chunks = retrieve("on-call escalation", "user-2", { enabledConnectors: ["google_drive"] });
    assert.deepEqual(
      chunks.map((c) => c.id),
      ["doc-3"]
    );
  });

  test("enabling only the other connector excludes Drive results", () => {
    const chunks = retrieve("on-call escalation", "user-2", { enabledConnectors: ["slack"] });
    assert.deepEqual(
      chunks.map((c) => c.id),
      ["slack-2"]
    );
  });

  test("an empty enabledConnectors list returns nothing, even with full permissions", () => {
    const chunks = retrieve("on-call escalation", "user-2", { enabledConnectors: [] });
    assert.deepEqual(chunks, []);
  });

  test("getById() re-checks connector state, not just permission", () => {
    // Both ids are permitted for user-2; only the connector filter should
    // exclude slack-2 here — this is the guard that stops a client from
    // reaching disabled-connector content by replaying it in `history`.
    const chunks = getById(["doc-3", "slack-2"], "user-2", ["google_drive"]);
    assert.deepEqual(
      chunks.map((c) => c.id),
      ["doc-3"]
    );
  });

  test("getById() defaults to every implemented connector when enabledConnectors is omitted", () => {
    const ids = getById(["doc-3", "slack-2"], "user-2")
      .map((c) => c.id)
      .sort();
    assert.deepEqual(ids, ["doc-3", "slack-2"]);
  });
});
