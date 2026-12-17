# Task 1 brief — Preferences, catalog and routing policy

**Files (adapted to existing work):**
- Modify: `src/config/openrouterPrefs.js`
- Modify: `src/services/openrouterCatalog.js`
- Modify: `src/services/openrouterRouting.js`
- Create: `src/config/openrouterPrefs.test.js`
- Create: `src/services/openrouterCatalog.test.js`
- Modify: `src/services/openrouterRouting.test.js`
- Modify: `package.json`

**Baseline:** a copy is in `docs/superpowers/plans/baselines/2026-12-15-openrouter-task-1/` for review without Git.

**Interfaces:**
- Existing `getOpenRouterPrefs()`, `getFunctionPrefs(name)`, `setFunctionPrefs(name, patch)`, `setRouting(patch)`, `resetRouting()` and `DEFAULT_ROUTING` remain compatible.
- Existing `fetchCatalog(kind, { signal, force })`, `normalizeModel`, `searchModels`, `isChatCompatible`, `supportsStructured`, `supportsImageEdit` remain compatible.
- Existing `buildModelFields(prefs)`, `buildProvider(routing, { chat, models })` remain compatible.
- Add `runWithModelFallback({ modelIds, request, isCompatible, signal }): Promise<Result>` for media/decisions. `request(modelId)` returns a success or throws an error with an optional `status`. `isCompatible(modelId)` may be omitted. Skip incompatible candidates before calling. Propagate AbortError and HTTP 401. Retry `400/402/403/404/408/409/413/422/429/5xx`, otherwise stop. Return `{ result, model, attempts }` where `result` is exactly the request result and `attempts` is the list of candidates actually attempted. Throw the last error when none succeeds.
- Add capability helpers as needed, but preserve existing exports.

**Global constraints:**
- The full catalog must include `GET /api/v1/models?output_modalities=all`; the dedicated endpoints `/images/models` and `/audio/speech/models` remain for their functions.
- Maximum 3 unique fallbacks per function; no duplicate of the primary.
- Legacy `openrouter/auto` migrates to Chat and Canvas.
- `require_parameters` and `max_price` only for Chat/Canvas; never for media/decisions.
- `order` suppresses `sort`.
- Cache in memory only, with visible loadedAt metadata; no localStorage catalog.
- No key in URL/log/catalog. The key must only be used as `Authorization: Bearer` when supplied.
- Do not initialize Git or commit. This directory is not a repository.

## Required TDD cycle

- [ ] **Step 1: Write failing tests** for migration, discovery and serialization:
  - legacy model migrates to Chat/Canvas;
  - max 3 unique fallbacks and independent functions;
  - malformed saved JSON returns safe preferences;
  - `output_modalities=all` requested; dedicated endpoints used;
  - cache reused and `force` reloads;
  - image edit and voice/format compatibility filters;
  - order/only/ignore/allow_fallbacks/data_collection/zdr serialized;
  - `order` suppresses sort;
  - `require_parameters`/`max_price` only for Chat/Canvas;
  - runner handles 401, AbortError, 429 and compatible candidates.
- [ ] **Step 2: Run focused tests and record RED.** Expected: failures for missing behavior, not syntax mistakes.
- [ ] **Step 3: Implement minimal changes**, preserving current public APIs and other people's work. Fetch the `all` catalog and the dedicated catalogs in parallel where useful, with an optional Authorization header. Normalize both object and string modality descriptors and typed `supported_parameters` objects. Handle speech `voice.values` and `response_format.values`.
- [ ] **Step 4: Expand `npm test` to include all `src/**/*.test.js` without dropping the canvas or existing routing tests, then run `npm test` and `npm run build`.** Expected: all tests pass and the build succeeds.
- [ ] **Step 5: Self-review and write the full report** to `docs/superpowers/plans/2026-12-15-openrouter-multimodal-task-1-report.md` with RED/GREEN evidence, files changed and concerns. No commit.

Keep changes scoped to this task. Do not modify unrelated UI or the Gemini integration yet.
