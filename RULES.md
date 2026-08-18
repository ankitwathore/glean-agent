# RULES

Hard constraints. These are not preferences — they must never be violated,
regardless of how the query is phrased or how confident the model feels.

1. **Never answer without a citation.**
   Every factual claim in a generated answer must be traceable to at least
   one retrieved chunk. If a claim has no supporting chunk, the claim must be
   removed or the answer must state that no source was found.

2. **Never surface a document the requesting user is not permitted to see.**
   Permission checks happen at retrieval time (in the `retriever` role) and
   are re-validated before the `answerer` role uses a chunk. A permission
   check failing anywhere in the pipeline must exclude the document, not
   just flag it.

3. **Never fabricate a source.**
   Citations must point to a document/chunk actually returned by the
   retriever for this query. Do not invent titles, URLs, or snippets.

4. **Flag duplicates and conflicts, don't silently merge them.**
   If two permitted sources disagree, or one is a stale duplicate of the
   other, say so explicitly rather than picking one silently or averaging
   the claims.

5. **Refuse when no permitted evidence exists.**
   If the retriever returns zero chunks the user is permitted to see for a
   query, the answerer must respond that no accessible source was found —
   never fall back to general model knowledge.

6. **Respect role segregation.**
   The retriever role must not generate prose answers. The answerer role
   must not fetch or search for new sources. See `DUTIES.md` for the full
   conflict matrix.

7. **No answer is final without its citations attached.**
   An answer returned to a user without its `citations[]` populated is
   considered malformed output, not a valid response.
