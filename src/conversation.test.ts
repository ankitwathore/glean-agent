import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { reformulateQuery, detectAmbiguity, dedupeById } from "./conversation.ts";
import type { SearchChunk } from "./retriever.ts";
import type { Turn } from "./types.ts";

function chunk(id: string, score?: number): SearchChunk {
  return {
    id,
    connector: "google_drive",
    title: id,
    url: `https://example.com/${id}`,
    snippet: "",
    content: "",
    permissionLevel: "viewer",
    score,
  };
}

describe("reformulateQuery", () => {
  test("returns the query unchanged when history is empty", () => {
    assert.equal(reformulateQuery([], "what about the runbook?"), "what about the runbook?");
  });

  test("concatenates the most recent user turn onto an elliptical follow-up", () => {
    const history: Turn[] = [{ role: "user", text: "What's the on-call escalation path?" }];
    assert.equal(
      reformulateQuery(history, "what about the runbook?"),
      "What's the on-call escalation path? what about the runbook?"
    );
  });

  test("skips a trailing assistant turn and still finds the last USER turn", () => {
    const history: Turn[] = [
      { role: "user", text: "What's the on-call escalation path?" },
      { role: "assistant", type: "clarify", text: "Which document did you mean?" },
    ];
    assert.equal(
      reformulateQuery(history, "the runbook one"),
      "What's the on-call escalation path? the runbook one"
    );
  });

  test("returns the query unchanged when history has no user turn at all", () => {
    const history: Turn[] = [{ role: "assistant", type: "refusal", text: "No permitted source." }];
    assert.equal(reformulateQuery(history, "try again"), "try again");
  });
});

describe("detectAmbiguity", () => {
  test("returns null for zero or one candidate", () => {
    assert.equal(detectAmbiguity([]), null);
    assert.equal(detectAmbiguity([chunk("doc-1", 3)]), null);
  });

  test("returns null when the top score is below the confidence floor", () => {
    assert.equal(detectAmbiguity([chunk("doc-1", 0.5), chunk("doc-2", 0.4)]), null);
  });

  test("returns null when the top candidate clearly wins", () => {
    assert.equal(detectAmbiguity([chunk("doc-1", 3), chunk("doc-2", 1)]), null);
  });

  test("returns the tied candidates when the top two scores are close", () => {
    const result = detectAmbiguity([chunk("doc-1", 3), chunk("doc-2", 2.5)]);
    assert.deepEqual(
      result?.map((c) => c.id),
      ["doc-1", "doc-2"]
    );
  });

  test("excludes a third candidate that isn't actually close to the top", () => {
    const result = detectAmbiguity([chunk("doc-1", 3), chunk("doc-2", 2.6), chunk("doc-3", 1)]);
    assert.deepEqual(
      result?.map((c) => c.id),
      ["doc-1", "doc-2"]
    );
  });

  test("a tie between two already-related (supersedes) chunks is NOT ambiguity", () => {
    const a: SearchChunk = { ...chunk("doc-1", 3), relation: { type: "supersedes", targetId: "doc-2", targetTitle: "doc-2" } };
    const b: SearchChunk = { ...chunk("doc-2", 3), relation: { type: "superseded_by", targetId: "doc-1", targetTitle: "doc-1" } };
    assert.equal(detectAmbiguity([a, b]), null);
  });

  test("a tie between two UNRELATED chunks is still flagged as ambiguous", () => {
    const result = detectAmbiguity([chunk("doc-1", 2), chunk("doc-4", 2)]);
    assert.deepEqual(
      result?.map((c) => c.id),
      ["doc-1", "doc-4"]
    );
  });
});

describe("dedupeById", () => {
  test("keeps the first occurrence of each id and preserves order", () => {
    const result = dedupeById([chunk("doc-1"), chunk("doc-2"), chunk("doc-1")]);
    assert.deepEqual(
      result.map((c) => c.id),
      ["doc-1", "doc-2"]
    );
  });
});
