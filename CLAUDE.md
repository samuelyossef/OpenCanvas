# espaço.branco (openconvas)

Public repository. React 18 + Vite 8 + Tailwind 4, plain JavaScript (no TypeScript). Users bring their own keys (Gemini, OpenRouter, Composio), so the only hosted backend is one stateless Vercel function: `api/composio.js`. Background agents run in an optional local server (`server/`, its own `package.json`).

## Commands

```bash
npm ci
npm ci --prefix server   # dependencies of the local agent server, also needed by npm test
npm run dev      # http://localhost:5173, also serves /api/composio
npm run lint
npm test         # node --test, files are *.test.js next to the code
npm run build
npm run local    # build + local agent server on http://localhost:4317
```

CI runs `npm ci`, `npm audit --audit-level=high`, `npm run lint`, test and build. Run lint, test and build before a PR.

## Where things are

- `src/App.jsx`: root component, send and edit flows (~2,900 lines; search it, do not read it whole). Put new logic in `src/lib` or `src/services`.
- `src/services/`: Gemini and OpenRouter clients, routing, Deep Research (LangGraph.js, import from `@langchain/langgraph/web`), Composio
- `src/lib/`: helpers (parsers, citations, RAG chunks split with LangChain.js, Canvas workbook and versions)
- `src/config/`: key storage, user preferences, AGENTS.md and skills

- `server/`: local server for background agents (Deep Agents, SQLite). Keys stay in memory; app writes always wait for approval.

## Rules

- New interface text goes in `src/i18n/en.js`, `pt.js` and `es.js`. Missing keys silently fall back to English.
- Never name a local variable `t`: it shadows the translation function, and lint rejects it.
- Keys live only in `localStorage` and travel in headers, never in URLs, logs or code.
- Add or update tests for logic in `src/lib`, `src/services` and `src/config`.
- `xlsx` is installed from `vendor/`; do not replace it with the npm version.
