// HTTP part of the local server: the built app, the Composio proxy and the agent API.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, resolve, sep } from "node:path";
import { Composio } from "@composio/core";
import { handleComposio } from "../api/_lib/composioHandler.js";
import { isAllowedRequest } from "./security.js";

const MAX_BODY_BYTES = 256 * 1024;
const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css",
  ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg",
  ".ico": "image/x-icon", ".woff2": "font/woff2", ".wasm": "application/wasm",
};

function send(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
  res.end(JSON.stringify(body));
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

async function serveFile(res, root, pathname) {
  let file = resolve(root, `.${pathname}`);
  if (file !== root && !file.startsWith(root + sep)) return send(res, 403, { error: "forbidden" });
  if (!extname(file)) file = join(root, "index.html");
  try {
    const data = await readFile(file);
    res.writeHead(200, {
      "Content-Type": TYPES[extname(file)] || "application/octet-stream",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "strict-origin-when-cross-origin",
    });
    res.end(data);
  } catch {
    send(res, 404, { error: "not_found" });
  }
}

export function createApp({ handleTasks, distDir }) {
  const root = resolve(distDir);
  return createServer(async (req, res) => {
    try {
      const pathname = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
      const isAgent = pathname.startsWith("/api/agent/");
      if (!isAllowedRequest(req.headers, { needsClientHeader: isAgent })) return send(res, 403, { error: "forbidden_origin" });

      if (isAgent || pathname === "/api/composio") {
        const raw = await readBody(req);
        if (raw === null) return send(res, 413, { error: "too_large" });
        let reply;
        if (isAgent) {
          let body;
          try {
            body = raw ? JSON.parse(raw) : undefined;
          } catch {
            return send(res, 400, { error: "invalid_json" });
          }
          reply = await handleTasks({ method: req.method, path: pathname, headers: req.headers, body });
        } else {
          reply = await handleComposio(
            { method: req.method, headers: req.headers, body: raw },
            { createClient: (apiKey) => new Composio({ apiKey }) },
          );
        }
        return send(res, reply.status, reply.body);
      }
      if (req.method !== "GET") return send(res, 405, { error: "method_not_allowed" });
      return await serveFile(res, root, pathname);
    } catch (error) {
      console.error(`[server] ${error?.name || "Error"}`);
      if (!res.headersSent) send(res, 500, { error: "server_error" });
    }
  });
}
