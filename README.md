# espaço.branco

Editorial and conversational workspace built with React and Gemini models. Clean interface, automatic routing between models, a Canvas for editing documents, table extraction, and agents with editable rules.

> **Open source demo.** The app has no built-in key. Each person uses their own Gemini API key.

## Features

- Chat with automatic model routing (the Decisions API `gemini-decision-1` picks the model and the response format).
- Canvas for documents, with quick actions and export to Markdown and CSV.
- Table extraction and display in Markdown.
- Image generation and editing (Nano Banana family) and text-to-speech (TTS).
- Optional Google Workspace integration via MCP (Gmail, Drive, Calendar), with human approval before any write.

## How to get your key

1. Go to [aistudio.google.com/apikey](https://aistudio.google.com/apikey) and create a key.
2. Open the app and go to **Settings**.
3. Paste the key into the **Gemini API key** field and click **Save**.

The key is stored only in your browser's `localStorage`. It is not sent to any server of this project and does not go into the source code or the build.

## OpenRouter (optional)

In **Settings > Models and routers**, paste a key from [openrouter.ai/keys](https://openrouter.ai/keys). Each function chooses its own model and can have up to **3 fallbacks**, used in order when the primary fails with a rate limit, unavailability, or a server error. Without a key, or without a model chosen for a function, that function stays on Gemini.

| Function | OpenRouter route | Notes |
| --- | --- | --- |
| Chat | `POST /api/v1/chat/completions` | Primary and fallbacks tried in order, one request per model; MCP tools depend on the model. |
| Canvas | `POST /api/v1/chat/completions` | Asks for JSON; fallbacks without structured output are removed before sending. |
| Image | `POST /api/v1/images` | Editing only with models that accept reference images (maximum 16). |
| Voice | `POST /api/v1/audio/speech` | Voice and format are checked against the voice catalog; PCM is played as WAV. |
| Decisions | `POST /api/v1/decisions` | Primary and up to 3 fallbacks; without a model, Decisions stays on Gemini. |

- **Catalog:** models come from the official OpenRouter discovery — `GET /models?output_modalities=all` for Chat/Canvas compatibility and dedicated catalogs (`/images/models`, `/audio/speech/models`, `/models?output_modalities=decisions`) for the other routes — and are cached only in the session's memory. Saving or removing the key reloads the catalog. A model that has disappeared from the catalog appears as **unavailable** (primary and fallbacks), stays visible, and is never deleted; the function asks for another choice before the call.
- **Effective model:** the response carries the model that actually answered (`json.model`), which replaces the chosen one in the label — a fallback that worked is never presented as the saved choice.
- **Routing:** under *Advanced routing* you set the order, sorting, allowed or ignored providers, data collection, ZDR, and a price cap (Chat and Canvas only). Image, voice, and Decisions never receive `max_price` or `require_parameters`. The **model fallback** (up to 3 per function, tried in order) is different from the **provider fallback** (`allow_fallbacks`, which lets OpenRouter switch providers for the same model) — the two coexist. The `max_price` cap limits the per-token/per-request price informed by the provider; there is no guarantee of a cap on the total cost of the session.
- **Web search:** chat uses `openrouter:web_search` with the Exa engine, at most 3 searches and 5 results per request. This is billed separately from the model.
- **Authentication errors (401):** stop the call and do not try fallbacks. Cancelling a call also does not trigger another model.
- **Privacy and cost:** prompts, attachments, and images are sent to OpenRouter and to the providers it chooses. `data_collection: deny` asks for providers that do not train on your data, and ZDR restricts retention — check each provider's policies. Set a credit limit at openrouter.ai/keys.
- **Current limitations:** no video, transcription, embeddings, reranking, voice cloning, URL Context, or Python execution through OpenRouter; there is no backend — everything runs in the browser with your key.
- The key is stored only in the browser's `localStorage` and is sent only in the `Authorization` header. It does not go into the code, URLs, logs, or catalog.

## Google Workspace (optional)

1. In Google Cloud, enable the **Drive**, **Gmail**, **Calendar**, and **Sheets** APIs.
2. On the consent screen, add the scopes `userinfo.email`, `userinfo.profile`, `drive.readonly`, `gmail.readonly`, `gmail.compose`, and `calendar.events`, and add your email as a test user.
3. Create an OAuth client of type **Web application** with the JavaScript origins `http://localhost` and `http://localhost:5173` (plus your production domain). No redirect URI is needed.
4. Paste the client ID into **Settings** and click **Sign in with Google**.

Without the client ID, the app runs in demo mode: nothing is read or created in your account. Access expires in about 1 hour; after that, sign in again.

## Run locally

Requirements: Node.js 18 or higher.

```bash
git clone https://github.com/YOUR-USERNAME/espaco-branco.git
cd espaco-branco
npm install
npm run dev
```

Open `http://localhost:5173`, add your key in **Settings**, and start chatting.

To build the production version:

```bash
npm run build
npm run preview
```

## Deploy on Vercel

1. Import the repository on Vercel.
2. Use the **Vite** framework. Build command: `npm run build`. Output directory: `dist`.
3. No environment variables are required. Each user enters their own key in the app.

## Structure

```
src/
  App.jsx                 root component and send/edit flows
  main.jsx                entry point
  config/
    constants.js          models, editorial rules, quick actions
    apiKey.js             reading and saving the Gemini and OpenRouter keys
    openrouterPrefs.js    per-function preferences and routing (localStorage)
  services/
    gemini.js             Gemini API calls (Decisions, text, TTS, image)
    openrouter.js         OpenRouter routes (chat, /images, /audio/speech, /decisions)
    openrouterRouting.js  model/provider fields and the fallback runner
    openrouterCatalog.js  discovery and normalization of the official catalogs
    openrouterDecisions.js  Decisions state/questions conversion
    *.test.js             contracts tested with node:test (npm test)
  mcp/
    googleMcp.js          MCP tools for Google Workspace
  lib/
    utils.js              formatting, files, model routing, tables
    notifications.jsx     toasts and synthesized audio
  components/             composer, messages, Canvas, settings
    OpenRouterRoutingPanel.jsx  tabs, search, fallbacks, and advanced routing
```

## Security

- API keys are not kept in the code. The `.env.example` file exists only as a reference, with no values.
- Calls use the `x-goog-api-key` header, not `?key=` in the URL, so the key does not show up in access logs.
- Write actions in Google Workspace (creating an email draft, creating an event) require confirmation, unless you enable automatic approval in Settings.

## License

MIT. See [LICENSE](./LICENSE).
