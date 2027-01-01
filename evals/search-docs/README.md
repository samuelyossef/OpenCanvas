# espaço.branco

Editorial and conversational workspace built with React and Gemini models. Clean interface, automatic routing between models, a Canvas for editing documents, table extraction, and agents with editable rules.

> **Open source demo.** The app has no built-in key. Each person uses their own Gemini API key.

## Features

- Chat with automatic model routing (the Decisions API `gemini-decision-2` picks the model and the response format).
- Canvas for documents, with quick actions and export to Markdown and CSV.
- Table extraction and display in Markdown.
- Image generation and editing (Nano Banana family) and text-to-speech (TTS).
- Optional connected apps (Notion, Slack, GitHub and others) through Composio, with your own key.
- Deep Research: a multi-step research run with a source list and citation checks.
- Spreadsheets: open, edit and extract tables in the chat and in Canvas.
- Interface in English, Portuguese and Spanish. The reply follows the language of your message.

## Documentation

- [CHANGELOG.md](./CHANGELOG.md): what changed in each version.
- [docs/GUIDE.md](./docs/GUIDE.md): how to use each part of the app (chat, Canvas, Deep Research, agents, connected apps).
- [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md): how the app and the local server are organized.
- [docs/RELEASING.md](./docs/RELEASING.md): how versions, tags and releases work.
- [CONTRIBUTING.md](./CONTRIBUTING.md): how to send a change.

The current version is in `package.json` and in [CHANGELOG.md](./CHANGELOG.md) (`1.2.0`).

## How to get your key

1. Go to [aistudio.google.com/apikey](https://aistudio.google.com/apikey) and create a key.
2. Open the app and go to **Settings**.
3. Paste the key into the **Gemini API key** field and click **Save**.

The key is stored only in your browser's `localStorage`. It is not sent to any server of this project and does not go into the source code or the build.

## OpenRouter (optional)

In **Settings > Models and routers**, paste a key from [openrouter.ai/keys](https://openrouter.ai/keys). Each function chooses its own model and can have up to **3 fallbacks**, used in order when the primary fails with a rate limit, unavailability, or a server error. Without a key, or without a model chosen for a function, that function stays on Gemini.

| Function | OpenRouter route | Notes |
| --- | --- | --- |
| Chat | `POST /api/v1/chat/completions` | Fallbacks are sent in the `models` field. |
| Canvas | `POST /api/v1/chat/completions` | Asks for JSON; fallbacks without structured output are removed before sending. |
| Image | `POST /api/v1/images` | Editing only with models that accept reference images (maximum 16). |
| Voice | `POST /api/v1/audio/speech` | Voice and format are checked against the voice catalog; PCM is played as WAV. |
| Decisions | `POST /api/v1/decisions` | Primary and up to 3 fallbacks; without a model, Decisions uses `typesafe/jev-1.16`, then `google/gemini-decision-2`. |

- **Catalog:** models come from the official OpenRouter catalogs and are cached for the session. Saving or removing the key reloads the catalog. A model that has disappeared from the catalog appears as unavailable, and the function asks for another choice.
- **Routing:** under *Advanced routing* you set the order, sorting, allowed or ignored providers, data collection, ZDR, and a price cap (Chat and Canvas only). Image, voice, and Decisions never receive `max_price` or `require_parameters`.
- **Web search:** chat uses `openrouter:web_search` with the Exa engine, at most 3 searches and 5 results per request. This is billed separately from the model.
- **Authentication errors (401):** stop the call and do not try fallbacks. Cancelling a call also does not trigger another model.
- **Privacy and cost:** prompts, attachments, and images are sent to OpenRouter and to the providers it chooses. Set a credit limit at openrouter.ai/keys.
- URL Context and Python execution do not exist through OpenRouter.
- The key is stored only in the browser's `localStorage` and is sent only in the `Authorization` header. It does not go into the code, URLs, logs, or catalog.

## Composio (optional)

Bring your own [Composio](https://composio.dev) **project key** (`ak_...`) in **Settings > Connected apps** to connect apps such as Notion, Slack, and GitHub. This uses Composio Platform sessions.

- **Thin proxy:** the browser calls `/api/composio`, a small Vercel function (`api/composio.js`). Composio's SDK runs only there, so it never loads in the browser.
- **Your key, your account:** the key stays in your browser's `localStorage` and travels in the `x-composio-api-key` header on each call. The function uses it for that request only. It does not store, log, or return it, and it refuses requests from other origins.
- **Identity:** each browser gets a random Composio user id, because each person brings their own key. There is no shared account.
- **Connecting apps:** *Connect* opens the Composio authorization link in a new tab. The list refreshes when you come back to the tab.
- **Local development:** `npm run dev` serves the same function through a Vite middleware.
- The agent can already call `searchComposioTools` and `executeComposioTool` from `src/services/composio.js`, but no chat flow uses them yet.

The repository also carries the official `composio` agent skill in `.agents/skills/composio` for coding agents working on this integration.

## Run locally

Requirements: Node.js 22.22.3 or higher (needed by `@composio/core`).

```bash
git clone https://github.com/samuelyossef/openconvas.git
cd openconvas
npm install
npm run dev
```

Open `http://localhost:5173`, add your key in **Settings**, and start chatting.

To build the production version:

```bash
npm run build
npm run preview
```

To run the test suite (Node's built-in test runner, no extra setup):

```bash
npm test
```

The interface is available in English (default), Portuguese, and Spanish; you can switch the language in the header.

## Background agents (local only)

In the chat, a request about your connected apps (Gmail, GitHub, Calendar, Slack…) runs as a background task: it keeps going with the tab closed, and its steps, approval request and result show in the conversation. It needs a Composio key, the apps switch on, and a small server on your own computer; on the published site the chat answers as usual. Messages with attachments, web search, research or images are not affected.

```bash
npm ci
npm ci --prefix server
npm run local    # builds the app and serves it on http://localhost:4317
```

- Open http://localhost:4317 and save your keys there again: the browser keeps them per address.
- With a Composio key, the agent can read your connected apps. Anything that creates, sends, changes or deletes waits for your approval.
- The server keeps keys in memory only. After a restart, an unfinished task waits for you to click **Continue**.
- Tasks are stored in `~/.espaco-branco` (change it with `ESPACO_DATA_DIR`). Each task stops after 40 model calls.

## Deploy on Vercel

1. Import the repository on Vercel.
2. Use the **Vite** framework. Build command: `npm run build`. Output directory: `dist`.
3. No environment variables are required. Each user enters their own key in the app.

## Structure

```
src/
  App.jsx                 root component and send/edit flows
  main.jsx                entry point
  config/                 constants, API key storage, user preferences
  i18n/                   interface strings (en, pt, es) and the language hook
  services/               Gemini and OpenRouter clients, quotas, routing, column fill
  lib/                    parsers, file extraction, Canvas helpers, notifications
  components/             composer, messages, Canvas views, settings, UI primitives
```

Tests live next to the code as `*.test.js` and run with `npm test`.

## Security

- API keys are not kept in the code. The `.env.example` file exists only as a reference, with no values.
- Calls use the `x-goog-api-key` header, not `?key=` in the URL, so the key does not show up in access logs.
- To report a vulnerability, see [SECURITY.md](./SECURITY.md).

## Contributing

Issues and pull requests are welcome. Read [CONTRIBUTING.md](./CONTRIBUTING.md) before opening a PR.

## License

MIT. See [LICENSE](./LICENSE).
