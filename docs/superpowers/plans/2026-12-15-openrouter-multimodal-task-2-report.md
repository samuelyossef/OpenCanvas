# Task 2 — implementation report

## Scope and baseline

- Base: `a01dabeece49e61d3c3ef4c1b5da28a9c6a3dd1c`.
- Requested commit: `feat: integrate OpenRouter chat and canvas routing`.
- No push, ledger change, component or work from another task was included.
- The functional service from `4055d9e` was restored as the starting point. The `decisionsClient` with no consumers and the nonexistent `openrouterError` import were not kept.
- The historical exports for text, image, voice and Decisions were preserved. In `constants.js`, the exports `STORAGE_KEYS`, `SPRING`, `PROMPTS`, `GEMINI_CONTENT_RULES`, `CHAT_MODELS`, `NANO_BANANA_MODELS`, `DICTATION` and `CANVAS_QUICK_ACTIONS` were restored; the current entries `summarize`, `translate`, `checklist` and `column-fill` and their instructions were kept.

## TDD — RED observed

Focused command:

```sh
node --test src/services/openrouterText.test.js
```

Two preliminary harness/baseline checks were not counted as behavioral RED:

1. The historical restoration still had ESM imports without extensions, causing `ERR_MODULE_NOT_FOUND` in `../config/apiKey`; the imports of the files in this task were made explicit.
2. The browser doubles needed a fake Gemini key and `FileReader`; this was fixed in the test, without a real key and without changing production behavior.

The next valid RED ran 18 tests: **8 passed and 10 failed for missing behavior**. The observed failures were:

- Exa parameters `max_uses: 3` and `max_results: 5` missing;
- no catalog lookup and no warning when the catalog fails;
- the image, PDF and audio filters missing;
- sending even without a compatible model;
- the label still tied to the configured model instead of `data.model`;
- the Canvas without validation of `structured_outputs` and of a missing saved model;
- Chat with attachment/MCP still sending the incompatible primary.

In the same RED, the tests for Gemini preservation without an OpenRouter key, exports, `fromOpenRouter`, 401 and cancellation already passed.

## Minimal implementation

- `toOpenRouterBody` continues to use `buildModelFields` and `buildProvider`: primary first, unique fallbacks (maximum three), only `model` without fallbacks, `order` taking precedence over `sort`, and the Chat Completions fields preserved.
- `google_search` generates a single entry, in the same array as the MCP functions:

  ```js
  { type: "openrouter:web_search", parameters: { engine: "exa", max_uses: 3, max_results: 5 } }
  ```

  No `plugins: [{ id: "web" }]` is created, and the server tool is not duplicated.
- The `chat` catalog is fetched only when there are special requirements (multimodal attachments, MCP or structured output), using `fetchCatalog("chat", { apiKey, signal })` and the Task 1 cache. A catalog already supplied in `options.catalog` is accepted for composition/testing.
- Compatibility uses the normalized fields `inputModalities`, `outputModalities` and `supportedParameters`. It requires `text` output; image requires `image`; PDF accepts `document`, `file` or `pdf`; audio requires `audio`; MCP requires `tools`; structured Canvas requires `structured_outputs`.
- Incompatible primary and fallbacks are removed before the POST. If no candidate fits, the error occurs before the POST. For the Canvas, a saved model missing from a loaded catalog also produces an explicit error before the POST.
- If the catalog fails for special requirements, only the primary is used, the unverified fallbacks are discarded for that request, and a compatibility-not-confirmed warning is emitted through `onAgentStep`. No saved preference is rewritten or deleted.
- `runWithModelFallback` controls the client's attempts. The first POST contains the compatible candidates in `models`; a new attempt uses the current candidate without resending the list. `AbortError` and 401 stop immediately; the HTTP error `Response` remains available to the consumer without consuming its body.
- Chat continues to read `getFunctionPrefs("chat")`; the structured Canvas continues to read `getFunctionPrefs("canvas")`; both use `getOpenRouterPrefs().routing`.
- `fromOpenRouter` keeps `json.model`, function calls, the OpenRouter message for the MCP loop, and reasoning and citations converted to the Gemini contract.
- The initial telemetry reports `OpenRouter · configured-model`. After the response, `data.model` replaces the label and emits a used-model step. The effective fallback is not presented as a saved preference nor as the Gemini `reserva`.
- Without an OpenRouter key, the Gemini paths for Chat and Canvas do not go through the new catalog/routing code.

## Task files

- `src/services/openrouter.js` — service restoration, server tool, filters, fallback and text/image/voice/Decisions contracts.
- `src/services/gemini.js` — telemetry/callback integration and effective model; explicit ESM imports.
- `src/config/constants.js` — only repair of the exports/contracts, preserving the current quick actions.
- `src/services/openrouterText.test.js` — 18 `node:test` tests, with storage and fetch mocked.
- `docs/superpowers/plans/2026-12-15-openrouter-multimodal-task-2-report.md` — this report.

## GREEN and verification

| Command | Observed result |
| --- | --- |
| `node --test src/services/openrouterText.test.js` | **18/18 passed**, 0 failures, 0 cancelled/skipped. |
| `npm test` | **111/111 passed**, 0 failures, 0 cancelled/skipped. |
| `npm run build` | **Success**, 2430 modules transformed, Vite build completed in 20.33 s. |

The build emitted only the non-blocking Vite warning, already known, about chunks larger than 500 kB; there was no compilation error.

## Self-review of the task diff

Review of the diff between `a01dabe` and this task's commit, without a subagent, as requested:

- Current quick actions preserved, including instructions and the IDs `summarize`, `translate`, `checklist` and `column-fill`.
- Gemini without an OpenRouter key covered by tests of URLs, bodies, schema and fallback for both Chat and Canvas.
- Filters cover the primary and fallbacks, including the case of an incompatible primary and the case with no compatible candidate.
- `openRouterImage`, `pcmToWav`, `openRouterSpeech` and `openRouterDecisions` remain with the implementation restored from `4055d9e`; comparing this file against `4055d9e` shows changes only in the imports and in the Chat/Canvas path.
- No `decisionsClient`, no import of `./openrouterError`, no `web` plugin, backend, SDK or new dependency.
- `git diff --check` reported no whitespace errors.
- The ledger and briefs created by other work remain outside the stage/commit.

## Correction round 1 — independent review

The review of commit `1a28cd5` found three important issues, all fixed in this round:

1. Compatibility queried the `chat` catalog (`output_modalities=text`), instead of the full catalog required for multimodal/structured requirements;
2. The catalog being unavailable in the Canvas could be silent;
3. OpenRouter errors encoded in HTTP 200 were converted into a success response and did not trigger the client's fallback.

### RED observed in the round

The regression tests were added before the production changes:

- the expectation of the full catalog (`/models?output_modalities=all`) failed because the implementation still queried `/models?output_modalities=text`;
- the Canvas contract failed because it did not expose `compatibilityWarning` when the catalog was unavailable;
- the encoded error cases `400`, `429` and `503` in HTTP 200 failed because there was only one call and the service returned an error as a response instead of trying the next candidate;
- the final error and the encoded `401` also failed because they did not carry the status nor preserve the real error body.

### GREEN and verification of the round

| Command | Observed result |
| --- | --- |
| `node --test src/services/openrouterText.test.js` | **24/24 passed**, 0 failures, 0 cancelled/skipped. |
| `npm test` | **117/117 passed**, 0 failures, 0 cancelled/skipped. |
| `npm run build` | **Success**, 2430 modules transformed, Vite build completed in 16.54 s. |

The build emitted only the non-blocking Vite warning, already known, about chunks larger than 500 kB; there was no compilation error.

### Implementation of the round

- Compatibility resolution now fetches `fetchCatalog("all", { apiKey, signal })`, preserving the cache per type.
- The Canvas captures the compatibility-not-confirmed warning and exposes it in the return as `compatibilityWarning`; the warning also accompanies HTTP errors.
- OpenRouter errors encoded in HTTP 200 become exceptions with `status` and `response`. The existing runner decides the policy: `400/429/503` advance to the fallback, `401` interrupts, and the last real error is returned to the consumer.
- No Gemini path without an OpenRouter key was changed.

### Files changed in the round

- `src/services/openrouter.js`
- `src/services/gemini.js`
- `src/services/openrouterText.test.js`

The ledger and planning artifacts are not part of this fix's commit.

## Concerns

- No functional concerns remain open for this task's requirements.
- The Vite chunk-size warning remains; it was not introduced or addressed here because it is outside the scope and does not block the build.
