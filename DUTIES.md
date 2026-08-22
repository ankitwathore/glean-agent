# DUTIES

glean-agent splits work across two roles so that "finding information" and
"generating an answer" are separately auditable. This segregation exists so
that a permission bug in retrieval can't be papered over by a confident
answer, and so that a prompt-injection or hallucination risk in generation
can't cause new, unvetted sources to be pulled in.

## Roles

### Retriever

**Responsibilities**
- Search connected sources (Google Drive, via `skills/retrieve-from-drive`)
  for documents relevant to the incoming query.
- Attach permission metadata (who/what can see this document) to every
  chunk it returns.
- Filter out any chunk the requesting user is not permitted to see *before*
  it leaves the retriever.
- Rank remaining chunks by relevance and return the top set to the answerer.

**Must never**
- Generate natural-language answers or summaries of content.
- Return a chunk without permission metadata attached.
- Return a chunk the requesting user is not permitted to see, even ranked
  low or marked "low confidence."

### Answerer

**Responsibilities**
- Generate an answer to the user's query strictly from the chunks the
  retriever handed it.
- Attach a citation (per `skills/format-citations`) to every factual claim.
- Detect and flag conflicting or duplicate sources instead of silently
  resolving them.
- Return a "no permitted source found" response when given zero chunks.

**Must never**
- Call the retriever again mid-generation, search for new sources, or
  browse the web.
- Include a claim that isn't backed by a chunk it was given.
- Treat the absence of evidence as license to use general model knowledge.

## Conflict matrix

| Action                                            | Retriever | Answerer |
|----------------------------------------------------|:---------:|:--------:|
| Search Google Drive                                 |    ✅     |    ❌    |
| Check document permissions                          |    ✅     |    ❌    |
| Rank/filter retrieved chunks                        |    ✅     |    ❌    |
| Generate prose answer                                |    ❌     |    ✅    |
| Attach citations to claims                           |    ❌     |    ✅    |
| Flag conflicting/duplicate sources                   |    ❌     |    ✅    |
| Fetch a new source mid-answer                        |    ❌     |    ❌    |
| Return content with no permission metadata           |    ❌     |    ❌    |
| Answer using unretrieved (general) knowledge         |    ❌     |    ❌    |

## Handoff contract

The only interface between the two roles is the retriever's output list of
chunks (`{ id, title, url, snippet, content, permissionLevel }`). The
answerer treats this list as the entire universe of available evidence for
that query — nothing more, nothing less.

## Where conversation mechanics live

Multi-turn conversation introduces logic that belongs to neither role:
reformulating a follow-up into a searchable query, and deciding whether this
turn's retrieval is too ambiguous to answer outright. Both live in
`src/conversation.ts` / `src/index.ts` — the orchestrator, not either GAP
role — so the conflict matrix above still holds unchanged: the retriever
still only ever searches, permission-checks, and ranks/filters (now also
cross-linking structural relation metadata between chunks it already
computed); the answerer still only ever generates prose from chunks it's
handed. Neither role is aware conversations exist.
