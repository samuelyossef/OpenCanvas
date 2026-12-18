import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath, URL } from "node:url";

// Serves the Vercel function api/composio.js under `npm run dev`, so the proxy works locally.
function composioDevApi() {
  return {
    name: "composio-dev-api",
    configureServer(server) {
      server.middlewares.use("/api/composio", async (req, res) => {
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        const raw = Buffer.concat(chunks).toString("utf8");
        const { default: handler } = await server.ssrLoadModule("/api/composio.js");
        const reply = {
          setHeader: (name, value) => res.setHeader(name, value),
          status(code) {
            res.statusCode = code;
            return reply;
          },
          json(body) {
            res.setHeader("Content-Type", "application/json");
            res.end(JSON.stringify(body));
          },
        };
        await handler({ method: req.method, headers: req.headers, body: raw }, reply);
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), composioDevApi()],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  optimizeDeps: {
    exclude: [
      "@extend-ai/react-xlsx",
      "@extend-ai/react-xlsx/vanilla",
      "@extend-ai/react-xlsx/internal",
    ],
    include: ["react", "react-dom", "react-dom/client", "react/jsx-runtime"],
  },
  worker: {
    format: "es",
  },
});
