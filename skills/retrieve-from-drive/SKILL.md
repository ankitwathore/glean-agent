# Skill: retrieve-from-drive

## Purpose

Permission-aware retrieval of documents from Google Drive for a given query.
This skill is owned by the `retriever` role (see `DUTIES.md`) and is the only
sanctioned way documents enter the answer pipeline.

## Multi-connector note

This skill's name predates multi-connector support and is kept for
continuity, but the pattern it describes — permission filter as a hard gate,
applied before ranking — is what every connector in `src/connectors.ts`
uses, not just Drive. `src/retriever.ts` now also searches Slack
(`tools/slack-search.yaml`) the same way. A disabled connector (see
`pages/connectors.tsx`) is filtered out even before the permission check
runs, so it behaves exactly like a source that was never connected at all.

## What "permission-aware" means here

Every document in Drive carries an access-control list (owner, shared users/
groups, link-sharing setting). This skill treats that ACL as a hard filter,
not a ranking signal:

1. Resolve the requesting user's identity and group memberships.
2. Query the source (`tools/google-drive-search.yaml`) for documents matching
   the query.
3. For each candidate document, check whether the requesting user's identity
   or any of their groups appears in the document's ACL.
4. Drop any document that fails the check — it is not returned, not
   truncated, not marked "restricted." It simply does not exist for this
   query.
5. Only documents that pass the check are chunked and returned.

This ordering matters: permission filtering happens *before* ranking, so a
highly relevant but unpermitted document can never leak into the result set
via a "just the title" or "just a snippet" shortcut.

## How retrieval works (current implementation)

`src/retriever.ts` implements this skill. In this submission it is backed by
a **mock data source** with the same shape as the real Google Drive Search
API response (see `tools/google-drive-search.yaml`), so the pipeline runs
end-to-end without live OAuth credentials. Swapping the mock for a real Drive
API client requires no change to this skill's contract or to the answerer.

## Output contract

Returns a ranked array of chunks:

```ts
{
  id: string;
  connector: "google_drive" | "slack" | ...;  // see src/connectors.ts
  title: string;
  url: string;
  snippet: string;
  content: string;
  permissionLevel: "owner" | "editor" | "viewer" | "none";
  score?: number;   // this call's relevance score; absent for getById() results
  relation?: { type: "supersedes" | "superseded_by"; targetId: string; targetTitle: string };
}[]
```

Only chunks with `permissionLevel !== "none"` for the requesting user are
ever included — `"none"` is used internally to represent a filtered-out
candidate during testing/debugging and must never appear in returned output.

`relation` is only ever attached when BOTH related chunks independently
appear in this same returned result set — a title is never surfaced via a
relation merely because it's related to something permitted, only because
it *itself* already passed the permission check for this call.

## Re-verifying a chunk cited earlier in a conversation

`getById(ids, userId, enabledConnectors?)` looks up specific documents by id
and applies the exact same permission *and* connector-enabled filters as a
fresh search. It exists so the answerer can draw on a source cited earlier
in a multi-turn conversation without the orchestrator ever trusting the
client's own conversation history: permission is re-checked against the
*current* `userId` (and connector state) on every call, so a tampered
history for an id the user isn't permitted to see, or whose connector has
since been disabled, simply returns nothing — never a leak.

## Ranking

Chunks are ranked by simple relevance scoring (keyword/embedding similarity
to the query, depending on implementation) after the permission filter has
already been applied. Ranking never restores a document that failed the
permission check.

## Failure behavior

If no document passes both the relevance and permission checks, this skill
returns an empty array — never a fallback to unfiltered results. See
`RULES.md` rule 5.
