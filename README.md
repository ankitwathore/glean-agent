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
| `skills/retrieve-from-drive/SKILL.md` | Spec for permission-aware document retrieval |
| `skills/format-citations/SKILL.md` | Spec for citation formatting/validation |
| `tools/google-drive-search.yaml` | Tool schema (input/output contract) for Drive search |
| `knowledge/enterprise-search.md` | Reference material on enterprise search problems/patterns |
| `src/retriever.ts` | Implements the `retriever` role and the retrieve-from-drive skill |
| `src/answerer.ts` | Implements the `answerer` role and the format-citations skill |
| `src/index.ts` | Orchestrates retriever → answerer; the `runtime.entrypoint` in `agent.yaml` |

## How it works

1. A query and `userId` come in via `POST /api/query`.
2. `src/retriever.ts` searches (mock) Google Drive data, filters results to
   documents the user is permitted to see, and ranks by relevance.
3. `src/answerer.ts` calls Claude with only the permitted chunks, requires
   every claim to carry a `[n]` citation marker, and refuses to answer if no
   permitted source was found.
4. The response is `{ answer, citations[], permissionsChecked: true }`.

**Note on Google Drive integration**: this submission uses a mock data
source with the same shape as the real Drive Search API (see
`tools/google-drive-search.yaml`) since no OAuth credentials are configured.
The retriever's interface is designed so a real Drive API client can be
substituted without changing `src/answerer.ts` or `src/index.ts`.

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
  -d '{"query": "how many days can I work remotely?", "userId": "user-1"}'
```

Mock users available: `user-1` (viewer on remote work + expense policies)
and `user-2` (editor/owner on remote work policy + on-call runbook).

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
