# OpenRouter Multimodal and Routing — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Configure and run OpenRouter models per function — Chat, Canvas, Image, Voice and Decisions — with an updated catalog, fallbacks and global provider routing.

**Architecture:** Add small modules for preferences, model discovery, provider policy and multimodal APIs. Keep the existing Gemini↔OpenAI adapter, connecting each call to its documented route. Introduce tests with `node:test` and a mocked `fetch`, with no backend or production dependencies.

**Tech Stack:** React 18, JSX, Vite 5, Tailwind CSS 4, OpenRouter HTTP API, Node.js built-in test runner

**Spec:** `docs/superpowers/specs/2026-12-15-openrouter-multimodal-design.md`

## Global Constraints

- Use `GET /api/v1/models?output_modalities=all` for full discovery and the dedicated catalogs for the Image and Voice routes.
- Chat and Canvas use `POST /api/v1/chat/completions`; Image uses `POST /api/v1/images`; Voice uses `POST /api/v1/audio/speech`; Decisions uses `POST /api/v1/decisions`.
- Each function saves one primary model and up to **3** fallbacks, with unique IDs.
- Keep compatibility with the old `openrouter/auto` preference and with all Gemini paths when there is no OpenRouter key.
- Do not send attachments or references to models without the required modalities.
- Do not send `require_parameters` or `max_price` for Image, Voice or Decisions.
- Do not store keys in code, logs, URLs or the catalog; they remain in `localStorage` and in the `Authorization` header.
- Do not add a backend, SDK, user account, video, transcription, embeddings, reranking or voice cloning.
- Migrate search to `openrouter:web_search` with `engine: "exa"`, `max_uses: 3`, `max_results: 5`; do not silently revert to the obsolete plugin.
- Do not repeat calls after cancellation; `401` stops fallbacks.
- Do not initialize Git in this directory; it is not a repository. Each step records verification without a commit.

## Review Focus

- A saved model that disappeared from the catalog: it must appear as unavailable and require a choice before the call.
- An edit fallback that does not accept images, or a TTS fallback that does not accept the voice/format: it must be skipped before sending.
- `401` or cancellation during an attempt: no additional model may be called.
- No OpenRouter key: Gemini calls and Nano Banana TTS must keep the previous behavior.
- Extensive list or invalid catalog response: the interface must remain usable and show a recoverable error.

---

## File structure

- `src/config/openRouterPrefs.js`: versioned preferences, migration, routing and selection per function.
- `src/services/openRouterCatalog.js`: discovery, session cache, filters and metadata.
- `src/services/openRouterRouting.js`: `provider` serialization, fallback policy and cancellation.
- `src/services/openrouter.js`: existing text adapter, server tool and converted response.
- `src/services/openRouterMedia.js`: image generation/editing and TTS.
- `src/services/openRouterDecisions.js`: Decisions payload and execution.
- `src/components/OpenRouterModelPicker.jsx`: search, selection and ordered list of fallbacks.
- `src/components/OpenRouterRoutingSettings.jsx`: global preferences and explanations.
- `src/components/ModelsRoutersPanel.jsx`: tabs, credentials and composition of the new controls.
- `src/services/gemini.js`: integration of the five routes without changing the Gemini path.
- `tests/*.test.js`: unit and HTTP contract tests, runnable without a browser or a real key.

### Task 1: Preferences, catalog and routing policy

**Files:**
- Create: `src/config/openRouterPrefs.js`
- Create: `src/services/openRouterCatalog.js`
- Create: `src/services/openRouterRouting.js`
- Create: `tests/openRouterPrefs.test.js`
- Create: `tests/openRouterCatalog.test.js`
- Create: `tests/openRouterRouting.test.js`
- Modify: `package.json`

**Interfaces:**
- Consumes: `getOpenRouterModel()` and `setOpenRouterModel()` from `src/config/apiKey.js`.
- Produces:
  - `OPENROUTER_FUNCTIONS = ["chat", "canvas", "image", "speech", "decisions"]`
  - `getOpenRouterPreferences(): Preferences`
  - `setOpenRouterFunctionModel(functionId, modelId): void`
  - `setOpenRouterFunctionFallbacks(functionId, modelIds): void`
  - `setOpenRouterRoutingPreferences(patch): void`
  - `setOpenRouterSpeechPreferences(patch): void`
  - `getOpenRouterFunctionModels(functionId): { model: string, fallbacks: string[] }`
  - `loadOpenRouterCatalog({ apiKey, force = false, signal }): Promise<Catalog>`
  - `getModelsForFunction(catalog, functionId, requirements = {}): Model[]`
  - `buildProviderPreferences(preferences, route, modelCount): object | undefined`
  - `runWithModelFallback({ modelIds, request, isCompatible, signal }): Promise<Result>`

- [ ] **Step 1: Create RED tests for migration, discovery and serialization**

In `tests/openRouterPrefs.test.js`, use `node:test`, `assert/strict` and an in-memory `localStorage`. Minimum asserts:
- the old preference migrates `openrouter/auto` to Chat and Canvas;
- each function accepts at most 3 unique fallbacks;
- changes to one function do not change another;
- invalid JSON returns safe preferences.

In `tests/openRouterCatalog.test.js`, mock `global.fetch` and verify:
- `output_modalities=all` is requested;
- the `/images/models` and `/audio/speech/models` endpoints are used;
- text, image, speech and decisions are filtered by output;
- the cache is reused and `force: true` reloads;
- edits without `input_references` and incompatible voice/format are excluded;
- a network error propagates without storing a partial catalog.

In `tests/openRouterRouting.test.js`, verify:
- `order`, `only`, `ignore`, `allow_fallbacks`, `data_collection` and `zdr` are sent on the routes;
- `order` suppresses `sort`;
- Chat/Canvas receive `require_parameters`, `max_price` and `sort.partition` only when applicable;
- Image/Voice/Decisions do not receive `require_parameters` or `max_price`;
- `401` and `AbortError` do not retry;
- `429` calls the next compatible model and returns `result.model` and `result.attempts`.

- [ ] **Step 2: Run the tests and observe RED**

Run: `node --test tests/openRouterPrefs.test.js tests/openRouterCatalog.test.js tests/openRouterRouting.test.js`

Expected: failures because the modules do not exist yet.

- [ ] **Step 3: Implement the configuration, catalog and policy modules**

In `openRouterPrefs.js`, use the key `espaco-branco:openrouter-preferences-v1`, migrate the legacy model only once, preserve TTS voice/format and return defensive copies. Preference per function: `{ model, fallbacks, voice?, responseFormat? }`. Default model for Chat/Canvas: `openrouter/auto`.

In `openRouterCatalog.js`, fetch the full catalog and the dedicated catalogs in parallel, sending authorization only when a key exists. Keep an in-memory session cache with `loadedAt`; never use `localStorage`. Normalize the `architecture` and `supported_parameters` descriptors. `requirements` accepts `{ inputModalities = [], requireImageReferences = false, voice = "", responseFormat = "", requiredParameters = [] }`.

In `openRouterRouting.js`, serialize preferences with deduplicated slugs and positive finite numbers. `runWithModelFallback` calls `request(modelId)` in order, skips incompatible models, propagates cancellation and `401`, tries the next one on `400/402/403/404/408/409/413/422/429/5xx`, and returns the last error when no model remains. The successful result preserves the value returned by `request` and adds attempt metadata without requiring a specific format.

- [ ] **Step 4: Add the test command and verify GREEN**

In `package.json`, add `"test": "node --test tests/*.test.js"`.

Run: `npm test`

Expected: all Task 1 tests pass.

- [ ] **Step 5: Record the verification of this step**

Record in this step's log that there is no Git commit, by project decision, and that `npm test` passed.

### Task 2: Chat, Canvas, server tool and the model actually used

**Files:**
- Modify: `src/services/openrouter.js`
- Modify: `src/services/gemini.js:65-67,301-320,471-520,700-745`
- Create: `tests/openrouterText.test.js`

**Interfaces:**
- Consumes: preferences and routing from Task 1.
- Produces:
  - `toOpenRouterBody(payload, model, options = {}): object`
  - `openRouterGenerate(payload, model, signal, options = {}): Promise<Response>`
  - `fromOpenRouter(json): { model, candidates }` preserved.

- [ ] **Step 1: Write RED tests for the payload and Chat/Canvas integration**

Verify:
- `models: [primary, ...fallbacks]` without duplicates;
- `provider` is included according to the policy;
- `google_search` generates `{ type: "openrouter:web_search", parameters: { engine: "exa", max_uses: 3, max_results: 5 } }` in `tools`;
- there is no `plugins: [{ id: "web" }]` nor a duplicated `openrouter:web_search` tool;
- MCP stays as `type: "function"` in the same array;
- the response `json.model` is kept in the converted Gemini format;
- text calls use the `chat` preference and structured Canvas uses `canvas`, not a single global model;
- without an OpenRouter key, the Gemini body and Gemini fallback do not change.

- [ ] **Step 2: Run the tests and observe RED**

Run: `node --test tests/openrouterText.test.js`

Expected: failures because `options`, the server tool and the per-function preferences do not exist yet.

- [ ] **Step 3: Implement the text integration**

In `openrouter.js`, accept `options.functionId`, `options.catalog` and `options.requirements`, and build the models array and the preferences from Task 1. Keep the old signature valid as `functionId: "chat"`. Convert the response without losing tools and citations.

In `gemini.js`, replace `getOpenRouterModel()` with the preferences of the corresponding function. Show `OpenRouter · configured-model` before, and the `data.model` actually used after the response, without confusing fallback with choice. In Canvas, select only models with `structured_outputs` when the catalog is loaded; do not send an incompatible fallback.

- [ ] **Step 4: Run tests and build**

Run: `npm test && npm run build`

Expected: green tests and a successful build.

- [ ] **Step 5: Record the verification of this step**

Record the absence of a Git commit and the results of the commands.

### Task 3: Image generation and editing through OpenRouter

**Files:**
- Create: `src/services/openRouterMedia.js`
- Modify: `src/services/gemini.js:805-896`
- Create: `tests/openRouterImage.test.js`

**Interfaces:**
- Consumes: catalog and `runWithModelFallback` from Task 1.
- Produces:
  - `openRouterGenerateImage({ prompt, references = [], signal, fetchImpl = fetch }): Promise<{ imageUrl, rawBase64, mimeType, caption, modelName, model }>`
  - `references`: `{ mimeType: string, data: string }[]`.

- [ ] **Step 1: Write RED tests for Image**

Verify:
- POST to `/api/v1/images` with `model`, `prompt`, `response_format: "b64_json"`;
- references use `{ type: "image_url", image_url: { url: "data:<mime>;base64,<data>" } }`;
- a model without `input_references` is skipped when there is an edit;
- `429` on the primary tries the next compatible model;
- `401` and cancellation do not try the next one;
- a `b64_json` response produces the same current image contract;
- a response URL is downloaded and converted when possible;
- a URL download error is explicit;
- without an OpenRouter key, it keeps using Nano Banana.

- [ ] **Step 2: Run the tests and observe RED**

Run: `node --test tests/openRouterImage.test.js`

Expected: failure because the `/images` route does not exist yet.

- [ ] **Step 3: Implement the image API and integrate it**

In `openRouterMedia.js`, implement the authenticated call, the parsing of `data[0]` and the fallback through the Task 1 runner. Load the catalog before sending references; when there are no references, all image models may take part. Report the model used in the return value.

In `callNanoBananaImageAPI`, convert attachments/the previous image once and delegate to OpenRouter when there is a key. Keep the Gemini implementation unchanged on the other path. Do not use Chat Completions for image models.

- [ ] **Step 4: Run tests and build**

Run: `npm test && npm run build`

Expected: green tests and a successful build.

- [ ] **Step 5: Record the verification of this step**

Record the absence of a Git commit and the results of the commands.

### Task 4: TTS with real models, voices and formats

**Files:**
- Modify: `src/services/openRouterMedia.js`
- Modify: `src/services/gemini.js:748-803`
- Create: `tests/openRouterSpeech.test.js`

**Interfaces:**
- Consumes: `speech` preferences, catalog and runner from Task 1.
- Produces:
  - `openRouterGenerateSpeech({ text, voiceName, signal, fetchImpl = fetch }): Promise<{ audioUrl, model, voice, responseFormat }>`
  - `openRouterGenerateImage(...)` stays compatible with Task 3.

- [ ] **Step 1: Write RED tests for TTS**

Verify:
- POST to `/api/v1/audio/speech` with `model`, `input`, `voice` and `response_format`;
- `output_delivery` is not sent;
- voice/format are validated against the catalog before the call;
- a fallback incompatible with the chosen voice is skipped;
- `audio/mpeg` becomes an Object URL without conversion;
- `audio/pcm` is wrapped in WAV, preserving the sample rate when available;
- a `401` error does not try the next model;
- without an OpenRouter key, the Gemini TTS path stays unchanged.

- [ ] **Step 2: Run the tests and observe RED**

Run: `node --test tests/openRouterSpeech.test.js`

Expected: failure because the `/audio/speech` route does not exist yet.

- [ ] **Step 3: Implement TTS and integrate it with the player**

In `openRouterMedia.js`, choose the persisted voice and format preference; prefer `mp3` if available, then `pcm`, and `wav` only if announced. Read the bytes and Content-Type, wrap raw PCM with the shared utility and create an Object URL. When the rate is not published, use 24 kHz and record that fallback in the return value, not as a confirmed provider fact.

In `callGeminiTTSAPI`, use OpenRouter when there is a key, keeping the current string return for compatibility with the player. If telemetry needs it, return an object compatible with the caller only after adapting all usage points; do not break the existing player.

- [ ] **Step 4: Run tests and build**

Run: `npm test && npm run build`

Expected: green tests and a successful build.

- [ ] **Step 5: Record the verification of this step**

Record the absence of a Git commit and the results of the commands.

### Task 5: Multimodal Decisions and local rules

**Files:**
- Create: `src/services/openRouterDecisions.js`
- Modify: `src/services/gemini.js:85-218`
- Create: `tests/openRouterDecisions.test.js`

**Interfaces:**
- Consumes: `decisions` preferences, catalog and runner from Task 1.
- Produces:
  - `openRouterDecide({ questions, state, signal, fetchImpl = fetch }): Promise<DecisionsResponse | null>`
  - `toOpenRouterDecisionState(inputBlocks): string | Array`

- [ ] **Step 1: Write RED tests for Decisions**

Verify:
- `choice`, `score` and `noul` are sent unchanged;
- image blocks become `image_url`; PDFs become `file`; audio and video have their documented shapes;
- text becomes a string `state` when there is no media;
- models without the required modality are skipped;
- success returns `answers` and `model` for the current parsing;
- failure of all models returns `null`, triggering the local rules;
- cancellation propagates `AbortError`;
- without an OpenRouter key, the Gemini Decisions endpoint stays unchanged.

- [ ] **Step 2: Run the tests and observe RED**

Run: `node --test tests/openRouterDecisions.test.js`

Expected: failure because the Decisions adapter does not exist.

- [ ] **Step 3: Implement Decisions and integrate it**

In `openRouterDecisions.js`, convert the `state`, apply the policy and return `null` after recoverable failures; `401` must propagate to key review, not be masked as a lack of decision. In `gemini.js`, build the questions once and choose OpenRouter or Gemini, preserving the current parsing, thresholds and badges. Use the model actually used in the badge when available.

- [ ] **Step 4: Run tests and build**

Run: `npm test && npm run build`

Expected: green tests and a successful build.

- [ ] **Step 5: Record the verification of this step**

Record the absence of a Git commit and the results of the commands.

### Task 6: Interface with tabs, search, fallbacks and global preferences

**Files:**
- Create: `src/components/OpenRouterModelPicker.jsx`
- Create: `src/components/OpenRouterRoutingSettings.jsx`
- Modify: `src/components/ModelsRoutersPanel.jsx`
- Modify: `src/components/ApiKeyField.jsx`
- Create: `tests/openRouterUIContracts.test.js`

**Interfaces:**
- Consumes: all preferences and the catalog from Task 1.
- Produces:
  - `<OpenRouterModelPicker functionId catalog requirements />`
  - `<OpenRouterRoutingSettings preferences onChange />`
  - `OpenRouterField({ onCredentialsChanged }): JSX.Element`
  - `ModelsRoutersPanel()` with tabs `chat`, `canvas`, `image`, `speech`, `decisions`.

- [ ] **Step 1: Write RED tests for the interface contracts**

Use behavior tests with ReactDOM and `act` when practical, or contract tests of pure functions extracted from the component. Verify:
- five tabs in the defined order;
- search finds name, ID and description, case-insensitively;
- selected models that are missing are flagged as unavailable;
- adding a fallback respects uniqueness and the maximum of 3;
- moving up/down changes the persisted order;
- saving a credential triggers a catalog update;
- changing the sort to `order` does not produce `sort`;
- there are no embedding/reranking/video options in the tabs.

- [ ] **Step 2: Run the tests and observe RED**

Run: `node --test tests/openRouterUIContracts.test.js`

Expected: failures because the components/contracts do not exist.

- [ ] **Step 3: Implement the components**

In `OpenRouterModelPicker`, show a search field, a filtered list with simple windowing if needed, capability badges, context and price, and primary and reorderable fallbacks. Keep the current selection even when it is unavailable, without silently erasing it.

In `OpenRouterRoutingSettings`, implement global controls, cost/privacy explanations, `max_price` fields only for text, partition only when there are multiple models, and a "Restore automatic routing" button.

In `ModelsRoutersPanel`, keep the existing Gemini sections and add an OpenRouter area with the five tabs. Remove the single model field from `OpenRouterField`, keeping key, explanations and saving; `onCredentialsChanged` reloads the catalog. In Image and Speech, show controls compatible with the loaded catalog.

- [ ] **Step 4: Run tests, build and browser inspection**

Run: `npm test && npm run build`

Expected: all tests and the build pass.

At `http://127.0.0.1:5173`, open Models and routers and verify the five tabs, search, fallback, global preferences, catalog update and no new errors in the console.

- [ ] **Step 5: Record the verification of this step**

Record the absence of a Git commit and the results of the commands and the inspection.

### Task 7: Integrated verification and documentation

**Files:**
- Modify: `README.md`
- Create: `tests/openRouterIntegration.test.js`
- Modify: `docs/superpowers/plans/2026-12-15-openrouter-multimodal-progress.md`

**Interfaces:**
- Consumes: all the previous interfaces.
- Produces: the complete configuration and execution flow, without a real key in tests.

- [ ] **Step 1: Write RED tests for the integrated flows**

Mock HTTP and validate the five flows: chat with server-side fallback; Canvas with JSON; image with reference; TTS with voice/format; Decisions with media. Include the cases from Review Focus: removed model, `401`, cancellation and absence of key.

- [ ] **Step 2: Run the tests and observe RED if any contract is not connected**

Run: `node --test tests/openRouterIntegration.test.js`

Expected: failures only in integrations that are still incomplete; if all are already connected, record that the tests were added as contract coverage before any fix and run the existing tests to prove there is no regression.

- [ ] **Step 3: Complete the integrations and document**

Update the README with the endpoints, functions, privacy, fallback, cost limits and configuration. Do not change documented contracts without updating their tests.

- [ ] **Step 4: Complete final verification**

Run: `npm test && npm run build`

Expected: all tests and the build pass, without new warnings. Inspect the app and confirm there are no regressions in the Gemini paths.

- [ ] **Step 5: Record the result and final review**

Record all results, decisions and limitations. Since there is no Git, do not initialize a repository or create a commit; the plan's history is the record of this implementation.
