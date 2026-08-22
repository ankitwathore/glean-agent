# glean-agent

A [GitAgentProtocol (GAP)](https://www.gitagent.sh/)-compliant enterprise
search agent. Given a natural-language question, it retrieves
permission-scoped documents and generates a citation-grounded answer — the
core pattern behind products like Glean — packaged so the agent itself
(identity, rules, duties, skills, tools) lives as version-controlled files.

## GAP structure

| File / dir | GAP role |
|---|---|
| `agent.yaml` | Manifest: model config, declared skills/tools, duty roles, compliance flags |
| `SOUL.md` | Identity and communication style |
| `RULES.md` | Hard constraints (citation required, permission enforcement, etc.) |
| `DUTIES.md` | Role segregation between `retriever` and `answerer`, with a conflict matrix |
| `skills/retrieve-from-drive/SKILL.md` | Spec for permission-aware document retrieval (connector-agnostic pattern) |
| `skills/format-citations/SKILL.md` | Spec for citation formatting/validation |
| `knowledge/enterprise-search.md` | Reference material on enterprise search problems/patterns |
| `src/retriever.ts` | Implements the `retriever` role and the retrieve-from-drive skill, across every connector |
| `src/connectors.ts` | Registry of connectors (id, name, category, `implemented` flag) — the source of truth for both the retriever's filtering and the settings UI |
| `src/answerer.ts` | Implements the `answerer` role and the format-citations skill |
| `src/conversation.ts` | Pure, orchestrator-only conversation mechanics: query reformulation, ambiguity detection — neither role's job, so it isn't part of either one |
| `src/index.ts` | Orchestrates retriever → answerer; the `runtime.entrypoint` in `agent.yaml` |
| `src/types.ts` | Shared `Citation`/`Turn`/`AgentResponse` types, used by both the server and the UI |
| `src/connectorPrefs.ts` | Client-only localStorage helper for which connectors are enabled |
| `pages/index.tsx` | The search UI: a multi-turn conversation thread with inline citations, clarifying questions, and supersession badges |
| `pages/connectors.tsx` | Settings UI for turning connectors on/off |
| `tools/google-drive-search.yaml`, `tools/slack-search.yaml` | Tool schemas (input/output contract) for each implemented connector |

## How it works

1. A query, `userId`, the prior conversation `history`, and the enabled
   `connectors` come in via `POST /api/query`.
2. `src/conversation.ts` reformulates an elliptical follow-up (e.g. "what
   about the other one?") into a searchable query using the last user turn,
   and checks whether this turn's fresh retrieval is genuinely ambiguous
   between two or more candidate documents.
3. `src/retriever.ts` searches (mock) data across every enabled connector,
   filters results to documents the user is permitted to see, ranks by
   relevance, and cross-links structural supersession relationships (e.g.
   "this document supersedes that one") between chunks that both appear in
   the result set. Chunks cited earlier in the conversation are re-verified
   against the *current* user's permissions **and** connector state
   (`getById`) before being reused — disabling a connector mid-conversation
   makes its previously-cited content unreachable too, not just new results.
4. If retrieval is ambiguous, the API returns a `clarify` response asking
   the user which document they meant — no Claude call is made. Otherwise
   `src/answerer.ts` calls Claude with only the permitted chunks (plus the
   conversation history for context), requires every claim to carry a `[n]`
   citation marker, and refuses to answer if no permitted source was found.
5. The response is one of:
   - `{ type: "answer", answer, citations[], permissionsChecked: true }`
   - `{ type: "clarify", question, permissionsChecked: true }`
   - `{ type: "refusal", answer, permissionsChecked: true }`

**Note on connector integration**: this submission uses mock data sources
with the same shape as the real Drive/Slack search APIs (see
`tools/*.yaml`) since no OAuth credentials are configured. The retriever's
interface is designed so a real API client can be substituted for any one
connector without changing `src/answerer.ts`, `src/index.ts`, or any other
connector.

## Connectors

`/connectors` is a settings screen for turning data sources on/off — visit
it at `http://localhost:3000/connectors` after starting the dev server. Ten
connectors are listed, matching the kind of directory a real Glean-style
product shows; **Google Drive and Slack are functionally real** (their own
mock corpora, ACLs, and — deliberately — a genuine cross-connector
disagreement: the Drive on-call runbook says escalate after 15 minutes,
a Slack message says the team tightened that to 10, so asking about the
on-call escalation path as `user-2` with both connectors on is a good way
to see the "flag conflicting sources" behavior in `RULES.md` rule 4 in
action). The other eight are shown as "Coming soon" — honestly, not as a
disabled-but-secretly-working toggle — since building out real ACL-modeled
mock data for all ten was out of scope for this submission.

Which connectors are enabled is a client-side preference (`localStorage`,
via `src/connectorPrefs.ts`) sent as the `connectors` field on every
request; there's no server-side session store (see the multi-turn
`history` design below for why). Turning off every connector disables the
search box in the UI rather than letting you submit a query that can only
ever come back empty.

## Running locally

```bash
npm install
cp .env.example .env   # then set ANTHROPIC_API_KEY
npm run dev
```

Query the API:

```bash
curl -X POST http://localhost:3000/api/query \
  -H "Content-Type: application/json" \
  -d '{"query": "on-call escalation path", "userId": "user-2", "history": [], "connectors": ["google_drive", "slack"]}'
```

`history` is optional and empty on the first turn; the client resends the
whole prior turn array (`Turn[]`, from `src/types.ts`) on each follow-up so
the server can reformulate elliptical queries and re-verify permission on
any previously-cited source before reusing it. `connectors` is also
optional and defaults to every implemented connector (`google_drive`,
`slack`) if omitted.

Mock users available at the API level: `user-1` (viewer on remote work +
expense policies, plus the matching Slack messages) and `user-2`
(editor/owner on remote work policy + on-call runbook, plus the matching
Slack messages). The UI (`pages/index.tsx`) always queries as `user-1` —
there's no user picker — so exercising `user-2`'s access means calling the
API directly, as above.

## Running tests

```bash
npm test
```

Runs `src/*.test.ts` under Node's built-in test runner
(`node --experimental-strip-types --test`) — no extra test framework
dependency. Covers the permission-critical `getById` re-check, connector
filtering (including that `getById` re-checks connector state too, not
just permission), supersession cross-linking, query reformulation, and
ambiguity detection.

## Type-checking

```bash
npm run typecheck
```

## Validating GAP compliance

If you have the `gitagent` CLI installed, validate the manifest against the
GAP spec from the repo root:

```bash
gitagent validate .
```

(See [open-gitagent/gitagent-protocol](https://github.com/open-gitagent/gitagent-protocol)
for the CLI and full spec.)

## Deploying to Vercel

```bash
npm i -g vercel
vercel
```

Set `ANTHROPIC_API_KEY` as an environment variable in the Vercel project
settings (Project → Settings → Environment Variables) before deploying to
production.

## Environment variables

| Variable | Required | Purpose |
|---|---|---|
| `ANTHROPIC_API_KEY` | Yes | Used by `src/answerer.ts` to call Claude |
