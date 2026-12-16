import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath, URL } from "node:url";

export default defineConfig({
  plugins: [react(), tailwindcss()],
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
