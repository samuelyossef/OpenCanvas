import { handleNvidia } from "./_lib/nvidiaHandler.js";

// Vercel function. Forwards model listing and chat calls to NVIDIA; see api/_lib/nvidiaHandler.js.
export default async function handler(req, res) {
  const out = await handleNvidia({
    method: req.method,
    headers: req.headers,
    body: req.body,
    query: req.query,
  });
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", out.contentType);
  res.status(out.status);
  if (out.stream) {
    // Pass the reply on as it arrives. If the upstream fails midway, the stream ends without its
    // closing "[DONE]" line, and the app reports the cut reply.
    const reader = out.stream.getReader();
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        res.write(value);
      }
    } catch {
      /* the app sees the missing closing line */
    }
    res.end();
    return;
  }
  res.send(out.text);
}
