// Next.js API route / Vercel serverless handler.
// Orchestrates: retriever (role) -> answerer (role), per DUTIES.md.
// This is the only place the two roles are wired together.

import type { NextApiRequest, NextApiResponse } from "next";
import { retrieve } from "./retriever";
import { answer, type Citation } from "./answerer";

interface RequestBody {
  query?: string;
  userId?: string;
}

interface ResponseBody {
  answer: string;
  citations: Citation[];
  permissionsChecked: true;
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ResponseBody | { error: string }>
) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed. Use POST." });
  }

  const { query, userId } = (req.body ?? {}) as RequestBody;

  if (!query || typeof query !== "string") {
    return res.status(400).json({ error: "Missing required field: query" });
  }
  if (!userId || typeof userId !== "string") {
    return res.status(400).json({ error: "Missing required field: userId" });
  }

  const chunks = retrieve(query, userId);
  const result = await answer(query, chunks);

  return res.status(200).json({
    answer: result.answer,
    citations: result.citations,
    permissionsChecked: true,
  });
}
