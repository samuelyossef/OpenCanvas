# Architecture

This document describes how espaço.branco is organized and where each kind of logic lives. For setup and features, see the [README](../README.md).

## Overview

The app is a static single-page application built with React 18, Vite 8 and Tailwind 4, written in plain JavaScript. It has no account system and no database on the project's side. Each person brings their own keys.

Three parts make up the system:

| Part | Where | Runs on | Purpose |
| --- | --- | --- | --- |
| Web app | `src/` | The user's browser | Chat, Canvas, settings, and all calls to model providers. |
| Composio proxy | `api/composio.js` | One stateless Vercel function (also served by Vite in `npm run dev`) | Runs the Composio SDK, which cannot run in the browser. |
| Local agent server | `server/` | The user's own computer, on `127.0.0.1:4317` | Runs background agent tasks for connected apps, with SQLite storage. Optional. |

The published site contains only the web app and the Composio proxy. The local server is never deployed.

## Web app (`src/`)

| Folder | Contents |
| --- | --- |
| `App.jsx` | Root component, the send and edit flows. It is large, so search it rather than reading it whole. New logic goes in `lib/` or `services/`. |
| `services/` | Provider clients and orchestration: Gemini (`gemini.js`), OpenRouter (`openrouter*.js`), Decisions (`decisions.js`, the only caller in the app, and `decisionsInput.js`; `decisionsEval.js`, `citationEval.js`, `columnEval.js` and others score the cases of `evals/` on the dev page `/?eval=decisions`), field extraction (`fieldExtraction.js`), Deep Research (`deepResearch*.js`), Composio (`composio*.js`), OCR (`ocr/`), quotas and column fill. |
| `lib/` | Pure helpers with tests: file parsing (`dataParsers.js`, `fileExtraction.js`, `pdfText.js`), citations, RAG chunks and document store (`ragChunks.js`, `ragDocuments.js`, `bm25.js`), Canvas workbook, spreadsheet edits and versions, research steps, conversation memory, notifications. |
| `config/` | Key storage (`apiKey.js`), model preferences, OpenRouter preferences, user instructions, constants. |
| `i18n/` | Interface strings in English (`en.js`), Portuguese (`pt.js`) and Spanish (`es.js`), and the language hook. |
| `components/` | Composer, messages, Canvas views, settings and shared UI primitives. |

### Libraries that do the heavy lifting

- **LangGraph.js** (`@langchain/langgraph/web`) drives the Deep Research graph in `services/deepResearch.js`.
- **LangChain.js text splitters** (`@langchain/textsplitters`) split documents into RAG chunks in `lib/ragChunks.js`.
- **PaddleOCR** (`@paddleocr/paddleocr-js`) reads text from scanned pages and images in the browser (`services/ocr/paddleOcr.js`).
- **SheetJS `xlsx`** is installed from `vendor/xlsx-0.20.3.tgz`, not from the npm registry. Do not replace it with the npm package.

### Model routing

- Chat and Canvas call Gemini directly, or OpenRouter when the user has a key and chose a model for that function.
- The Decisions API model `gemini-decision-2` picks the model and response format for a request with no output tokens. Only greetings and thanks skip it; it receives the request, the last two messages of the person and the names of attached files.
- In attached documents above 24,000 characters, the same API reorders the 20 best BM25 passages of a follow-up question, and the 6 best go to the model. In research with documents, it also decides whether the passages answer a subquestion without the web. Those passages go to the Decisions provider. Without an answer, the word rules decide.
- **Extract fields** in the Canvas uses the value questions of OpenRouter (`extract_text`, `extract_number`, `extract_date`) on `cloudflare/clairic`, with `liquid/d1.2` as fallback, whatever model the Decisions tab has. One request per document sends its text (up to 150,000 characters); the returned span points to the page. Gemini has no extraction models.
- After an answer is on screen, one Decisions request says which citations are backed by their passage. It sends the cited sentences and passages, marks each citation as confirmed, not found or not checked, and never changes the text. A source with no passage stays unchecked.
- Reasoning and agents are turned on only when a task needs them.

## Keys and data

- Keys are stored only in the browser's `localStorage`.
- Keys travel in request headers (`x-goog-api-key`, `Authorization`, `x-composio-api-key`), never in URLs, logs or source code.
- The Composio proxy uses the key for that request only and does not store, log or return it.
- The local server keeps keys in memory only. Task text and results are stored in an unencrypted SQLite file in `~/.espaco-branco` (or `ESPACO_DATA_DIR`).

## Local agent server (`server/`)

- `index.js` starts the server on `127.0.0.1` and disables LangSmith tracing. This only stops LangSmith from receiving task content. Each task is still sent to the model provider the user chose (Gemini or OpenRouter), as in the rest of the app.
- `app.js` serves the built app and the task API. It accepts only same-origin requests from the local app.
- `taskApi.js` and `taskStore.js` manage tasks in SQLite.
- `runner.js` runs each task as a LangGraph graph with `deepagents`, and stops a task after 40 model calls.
- `appTools.js` and `apps.js` define the connected-app tools. Any action that creates, sends, changes or deletes waits for approval in the interface.

## Tests and checks

- Tests sit next to the code as `*.test.js` and run with Node's built-in runner (`npm test`). The server's tests are included.
- CI runs `npm ci`, `npm audit --audit-level=high`, `npm run lint`, `npm test` and `npm run build` on every pull request.
- The language files must have the same keys and placeholders. `i18n/i18n.test.js` checks this.

## Where to change things

| To change | Start in |
| --- | --- |
| A send or edit flow | `src/App.jsx` (then move the logic to `lib/` or `services/`) |
| A provider call | `src/services/gemini.js` or `src/services/openrouter*.js` |
| Deep Research steps | `src/services/deepResearch*.js`, `src/lib/researchSteps.js` |
| Canvas spreadsheets | `src/lib/canvasSpreadsheet.js`, `src/lib/workbookEdit.js`, `src/components/CanvasSpreadsheetView.jsx` |
| Canvas versions | `src/lib/canvasVersions.js` |
| Original document panel | `src/components/OriginalDocumentPanel.jsx`, `src/components/extend/pdf-viewer.tsx` (EmbedPDF), `src/lib/passageRects.js` |
| Interface text | `src/i18n/en.js`, `pt.js`, `es.js` (all three) |
| Background agents | `server/runner.js`, `server/appTools.js` |
