# espaço.branco (openconvas)

Public repository. React 18 + Vite 8 + Tailwind 4, plain JavaScript (no TypeScript). Users bring their own keys (Gemini, OpenRouter, NVIDIA, Composio), so there is no backend beyond two stateless Vercel functions: `api/composio.js`, and `api/nvidia.js`, which exists only because NVIDIA's API sends no CORS headers and cannot be called from the browser.

## Commands

```bash
npm ci
npm run dev      # http://localhost:5173, also serves /api/composio
npm run lint
npm test         # node --test, files are *.test.js next to the code
npm run build
```

CI runs `npm ci`, `npm audit --audit-level=high`, `npm run lint`, test and build. Run lint, test and build before a PR.

## Where things are

- `src/App.jsx`: root component, send and edit flows (~2,900 lines; search it, do not read it whole). Put new logic in `src/lib` or `src/services`.
- `src/services/`: Gemini and OpenRouter clients, routing, Deep Research (LangGraph.js, import from `@langchain/langgraph/web`), Composio
- `src/lib/`: helpers (parsers, citations, RAG chunks split with LangChain.js, Canvas workbook and versions)
- `src/config/`: key storage, user preferences, AGENTS.md and skills

## Rules

- New interface text goes in `src/i18n/en.js`, `pt.js` and `es.js`. Missing keys silently fall back to English.
- Never name a local variable `t`: it shadows the translation function, and lint rejects it.
- Keys live only in `localStorage` and travel in headers, never in URLs, logs or code.
- Add or update tests for logic in `src/lib`, `src/services` and `src/config`.
- `xlsx` is installed from `vendor/`; do not replace it with the npm version.
