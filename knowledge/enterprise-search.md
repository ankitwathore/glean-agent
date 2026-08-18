# Enterprise Search: problems and patterns

Reference material for how glean-agent approaches enterprise search, and how
that maps to the problems products like Glean solve.

## The problems

**Fragmented data.** Organizational knowledge is scattered across Drive,
Slack, Confluence, Jira, email, and code repos, each with its own search
that doesn't see the others. A user has to know which system holds the
answer before they can even search for it.

**Permission leakage.** Naive search-and-summarize systems are prone to
surfacing content a user shouldn't see — either directly, or indirectly by
summarizing across permitted and unpermitted sources without distinguishing
them. This is the single most dangerous failure mode for an enterprise
search product, worse than returning irrelevant results.

**Stale or conflicting answers.** The same question often has multiple
documented answers of different ages (an old policy doc, a newer Slack
thread that supersedes it, a wiki page nobody updated). Systems that pick
one source silently, without surfacing the conflict, mislead users
confidently.

**Ungrounded generation.** LLM-based assistants can produce fluent,
plausible-sounding answers that aren't actually backed by any real document
— especially dangerous in an enterprise context where the answer might
inform a compliance or financial decision.

## How Glean addresses this (for reference)

Glean's architecture (per public docs/materials): connectors sync content
and metadata from 275+ source systems into a permission-aware index;
real-time indexing respects source ACLs so downstream Search, Chat, and
Assistant experiences all share the same permission-scoped view; a knowledge
graph relates entities across systems; retrieval combines vector (semantic)
search with live fetches, feeding a RAG-based chat/assistant grounded in the
indexed, permission-filtered data.

## How glean-agent applies these patterns

- **Retrieval-then-generation, strictly separated** (`DUTIES.md`): the
  retriever role owns search and permission filtering; the answerer role
  owns generation and citation enforcement. Neither role can compensate for
  the other's mistakes, which keeps each one auditable in isolation.
- **Permission filtering as a hard gate, not a ranking signal**
  (`skills/retrieve-from-drive`): unpermitted documents are dropped before
  ranking, not down-ranked or summarized-with-caveats.
- **Citation as the unit of trust** (`skills/format-citations`): every claim
  traces to a specific chunk from a specific document, so a user can verify
  the answer in seconds instead of trusting the model's fluency.
- **Explicit conflict/duplicate flagging** (`RULES.md` rule 4): when sources
  disagree, the answer says so instead of silently picking a winner.
- **Fail closed, not open** (`RULES.md` rule 5): no permitted evidence means
  no answer from general knowledge — the system declines rather than
  guesses.

## Scope of this submission

This is a single-connector (Google Drive, mocked) proof of the architecture,
not a multi-connector product. The retriever/tool interfaces are designed so
additional connectors (Slack, Confluence, Jira, code repos) can be added
later without changing the answerer, the citation format, or the duty
separation described above.
