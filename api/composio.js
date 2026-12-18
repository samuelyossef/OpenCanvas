import { Composio } from "@composio/core";
import { handleComposio } from "./_lib/composioHandler.js";

// Vercel function. The user's Composio key comes in the `x-composio-api-key` header and is used
// only for the request. Nothing is stored or logged here.
export default async function handler(req, res) {
  const { status, body } = await handleComposio(
    { method: req.method, headers: req.headers, body: req.body },
    { createClient: (apiKey) => new Composio({ apiKey }) },
  );
  res.setHeader("Cache-Control", "no-store");
  res.status(status).json(body);
}
