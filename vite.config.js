import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath, URL } from "node:url";
import { readdirSync, readFileSync } from "node:fs";

// Serves the Vercel functions under `npm run dev`, so the proxies work locally.
function vercelApiDev(route, file) {
  return {
    name: `${route.slice(1)}-dev-api`,
    configureServer(server) {
      server.middlewares.use(route, async (req, res) => {
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        const raw = Buffer.concat(chunks).toString("utf8");
        const url = new URL(req.url || "", "http://localhost");
        const { default: handler } = await server.ssrLoadModule(file);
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
          send(body) {
            res.end(body);
          },
          write(chunk) {
            res.write(chunk);
          },
          end() {
            res.end();
          },
        };
        // An error here must not escape the middleware: an unhandled rejection stops the dev server.
        try {
          await handler(
            { method: req.method, headers: req.headers, body: raw, query: Object.fromEntries(url.searchParams) },
            reply,
          );
        } catch (error) {
          console.error(`[${route}] ${error?.name || "Error"}`);
          if (!res.headersSent) {
            res.statusCode = 500;
            res.setHeader("Content-Type", "application/json");
          }
          res.end(JSON.stringify({ error: { message: "Erro interno no servidor de desenvolvimento." } }));
        }
      });
    },
  };
}

// pdf.js loads its image decoders (JBIG2/CCITT scans, JPEG 2000) at run time, by file name.
// Without them those pages render blank, so they are served in dev and copied into the build.
function pdfjsWasm() {
  const dir = fileURLToPath(new URL("./node_modules/pdfjs-dist/wasm/", import.meta.url));
  const files = readdirSync(dir);
  return {
    name: "pdfjs-wasm",
    configureServer(server) {
      server.middlewares.use("/pdfjs/wasm", (req, res, next) => {
        const name = files.find((file) => `/${file}` === (req.url || "").split("?")[0]);
        if (!name) return next();
        res.setHeader("Content-Type", name.endsWith(".wasm") ? "application/wasm" : "text/javascript");
        res.end(readFileSync(dir + name));
      });
    },
    generateBundle() {
      for (const name of files) {
        this.emitFile({ type: "asset", fileName: `pdfjs/wasm/${name}`, source: readFileSync(dir + name) });
      }
    },
  };
}

// PaddleOCR.js runs its inference in a Web Worker, which loads onnxruntime-web's WASM files at run time.
// Without `wasmPaths` it fetches them from a CDN, so the files are served from the app's own origin
// (dev and build) and the worker uses the same onnxruntime-web version as the page. The asyncify and
// jspi variants are left out: the default backend does not use them.
const ORT_WASM_FILES = /^ort-wasm-simd-threaded(\.jsep)?\.(wasm|mjs)$/;
function ortWasm() {
  const dir = fileURLToPath(new URL("./node_modules/onnxruntime-web/dist/", import.meta.url));
  const files = readdirSync(dir).filter((file) => ORT_WASM_FILES.test(file));
  const mime = (name) => (name.endsWith(".wasm") ? "application/wasm" : "text/javascript");
  return {
    name: "ort-wasm",
    configureServer(server) {
      server.middlewares.use("/ort", (req, res, next) => {
        const name = files.find((file) => `/${file}` === (req.url || "").split("?")[0]);
        if (!name) return next();
        res.setHeader("Content-Type", mime(name));
        res.end(readFileSync(dir + name));
      });
    },
    generateBundle() {
      for (const name of files) {
        this.emitFile({ type: "asset", fileName: `ort/${name}`, source: readFileSync(dir + name) });
      }
    },
  };
}

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    pdfjsWasm(),
    ortWasm(),
    vercelApiDev("/api/composio", "/api/composio.js"),
  ],
  // The agent API lives in the local server (`node server/index.js`).
  server: {
    proxy: { "/api/agent": { target: "http://127.0.0.1:4317", changeOrigin: false } },
  },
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
