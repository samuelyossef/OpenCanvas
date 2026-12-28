import { handleNvidia } from "./_lib/nvidiaHandler.js";

// Vercel function. Forwards model listing and chat calls to NVIDIA; see api/_lib/nvidiaHandler.js.
export default async function handler(req, res) {
  const { status, contentType, text } = await handleNvidia({
    method: req.method,
    headers: req.headers,
    body: req.body,
    query: req.query,
  });
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", contentType);
  res.status(status).send(text);
}
