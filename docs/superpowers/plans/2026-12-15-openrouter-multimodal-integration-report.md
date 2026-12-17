# OpenRouter multimodal integration report

**Branch:** `feat/openrouter-multimodal-integration` (based on `origin/main` @ `13733b0`)
**Source:** `feat/openrouter-multimodal-execution` @ `922b36b` (Tasks 2–7, forked from `16930c6`)
**Date:** 2026-12-16

## Method

The execution branch forked from `16930c6`, while main absorbed overlapping OpenRouter work via
PRs #10, #12, #13, #14, #15, #17, #22, #27 and #36 — some squash-merged from the same features
(e.g. PR #12 = execution `d73d29f`). A file-level copy would have clobbered main's newer work
(single-active-provider, retry policy, translations, `requestAttempt`, new non-OpenRouter modules).
Every divergent file was mapped (`git diff origin/main..922b36b --stat`) and read in both versions
before deciding.

## Per-file decisions

### Services

| File | Decision | Details |
| --- | --- | --- |
| `src/services/openrouterRouting.js` | **kept main** | Binding ruling #1: main's runner (`onAttempt`, `retryAfterMs`, no-status → next candidate) is a superset; execution branch did not change it functionally. |
| `src/services/openrouterCatalog.js` | **kept main** | Binding ruling #2: execution's version is the same content minus main's newer `chatComposerOptions`/`formatContextWindow` (PR #13), translation-only otherwise. Main already exports `supportsVoice`/`supportsResponseFormat`. |
| `src/services/openrouter.js` | **merged** | Chat (`openRouterGenerate`) and image (`openRouterImage`) kept from main — main is a superset (HTTP-200-encoded error conversion, `all`-catalog compatibility with Canvas missing-model pre-POST error, edit-mode catalog gating, URL download without the key, effective-model return, lean-400 retry, `fetchWithAttemptTimeout`, `x-openrouter-model` header). Applied from execution: rich voice contract (`chooseSpeechFormat`, `speechBlobFromBytes`, `openRouterGenerateSpeech` with catalog validation, per-candidate mp3→pcm→wav, persisted format never swapped, manual voice with recomputed warning, primary-only on catalog failure) + `openRouterSpeech` behavior-compatible wrapper; `openRouterDecisions` rebuilt on `runWithModelFallback` with `stateRequirements`/`modelSupportsState` pre-POST filtering (primary included), decisions-catalog gating, missing-model explicit error; new `openRouterDecide` (null only on recoverable failure; 401/AbortError propagate). Retry policy stays main's (ruling #1): no-status errors fall to the next candidate. New/modified code commented in English. |
| `src/services/openrouterDecisions.js` | **merged** | Kept main's translated helpers (`toDecisionsQuestions`, `decisionCandidates`, `isRetryableDecisionStatus` — still exported and tested); added execution's audio (`input_audio`) and video (`video_url`) conversion in `toDecisionsState`, plus `stateRequirements` and `modelSupportsState`. English comments. |
| `src/services/gemini.js` | **merged** | Kept main's Canvas branch (compatibility warning already propagates into thrown errors and the returned result) and image branch (already delegates with catalog/fallbacks). Decisions branch now delegates to `openRouterDecide` (recoverable failure → null, no silent Gemini upload with attachments; 401/AbortError propagate) and passes the effective model to the badge. `normalizeDecisionAnswers(answers, effectiveModel)` gains the effective-model badge (`Decision 1 · <model> (…%)`). Speech branch delegates to `openRouterGenerateSpeech` (`responseFormat: speech.responseFormat || ""` so the auto per-candidate format applies; persisted format still honored), replacing main's local runner + old-shape compatibility check. Removed imports that became unused (`runWithModelFallback`, `supportsVoice`, `supportsResponseFormat`; also the pre-existing unused `supportsImageEdit`). Kept main's `isOpenRouterActive` gate (PR #17, single active provider) over execution's plain key check. |
| `src/services/requestAttempt.js`, `intentRouting.js`, `dataParsers.js`, `geminiQuota.js` (+ tests) | **kept main** | Main-only modules; untouched. |
| `src/components/ColumnFillPanel.jsx`, `src/services/columnFill.js` (+ test) | **kept main** | Execution's only deltas were the absence of main's newer activity logging; the `openRouterDecisions` injection point is unchanged and compatible with the runner-based service. |

### Components

| File | Decision | Details |
| --- | --- | --- |
| `src/components/openrouterUiContracts.js` | **applied ours (new)** | Execution's Task 6/7 pure contracts (`FUNCTION_TABS`, `eligible`, `addFallback`, `moveFallback`, `partitionAllowed`, `loadedAtText`, `speechOptions`, `shouldApply`, `missingModelIds`), translated to English. |
| `src/components/OpenRouterRoutingPanel.jsx` | **merged** | Kept main's panel (including the context-window display from PR #13 and the unavailable-primary alert). Applied from execution: contracts extraction/reuse, `credentialsVersion` prop (renamed from main's equivalent `refreshToken`; same reload-on-key-save behavior), stale-response guard (`shouldApply` request ids), "Atualizar modelos" force-reload button, `loadedAtText` display, fallback marking "(indisponível)" via `missingModelIds`, catalog-driven `speechOptions` (no fixed mp3/pcm list), per-tab `eligible` filtering for image/speech/decisions. |
| `src/components/ModelsRoutersPanel.jsx` | **merged** | Kept main's panel (provider tabs from PR #17); now passes `credentialsVersion={keyVersion}`. |
| `src/App.jsx`, `AIComposer.jsx`, Canvas/other components | **kept main** | All divergences are main's newer features (PRs #14–#34) or execution's older base; no OpenRouter functional delta from execution. |

### Tests

| File | Decision | Details |
| --- | --- | --- |
| `src/services/openrouterText.test.js` | **kept main** | Main's file (36 tests, English) already contains translated equivalents of every execution test (encoded-200 errors, Canvas warning, `all`-catalog) plus main's newer tests (lean-400, Retry-After, Gemma system merge, network drop, non-JSON, 401 stop — PRs #22/#27/#36). Ruling #6 anticipated this: prefer main's. |
| `src/services/openrouterImage.test.js` | **kept main** | Main's file (19 tests) is the translation of the same suite; no functional delta. |
| `src/services/openrouterRouting.test.js`, `openrouterCatalog.test.js` | **kept main** | Our branch did not change them (ruling #6). |
| `src/services/openRouterIntegration.test.js` | **merged** | Verified main added only the newer single-model-per-request chat semantics (PR #22) since `16930c6` — kept. Added execution's two Task 7 tests (translated): saved choices preserved with explicit pre-POST errors for missing models across image/speech/decisions; provider hygiene (`require_parameters`/`max_price` never sent outside Chat). Result: 21 tests, matching the intended superset count. |
| `src/services/openrouterDecisions.test.js` | **merged** | Execution's 19 tests (pure helpers incl. audio/video/state requirements + service contracts) translated to English; `configure()` now also sets `espaco-branco:active-provider: "openrouter"` because main's `callGeminiDecisionsAPI` gates on `isOpenRouterActive`. Supersedes main's 6-test file (its tests are included). Badge test exercises the new effective-model badge. |
| `src/services/openrouterSpeech.test.js` | **applied ours (new)** | Execution's 17-test suite translated to English, with the same `active-provider` wiring. |
| `src/components/openrouterUiContracts.test.js` | **applied ours (new)** | Execution's suite as-is, translated to English. |

### README

**merged (translated).** Applied the execution branch's OpenRouter documentation onto main's English
README: discovery catalogs (`/models?output_modalities=all` + dedicated catalogs), effective model,
model-vs-provider fallback distinction, `max_price` Chat/Canvas-only with no total-cost guarantee,
`data_collection` vs ZDR, limitations list, and the expanded structure section. No Portuguese
introduced. One accuracy fix: the Chat table row now says "Primary and fallbacks tried in order, one
request per model" because main's implementation (PR #22) no longer sends the `models` field — both
branches' older text claimed the `models` field, which contradicts the integrated code.

## Suite and build

- 26 test files, **354 tests, 354 passing, 0 failing** (`node --test` with explicit paths).
- Per file: uiContracts 10, xlsxViewerNoDarkMode 3, modelPrefs 3, openrouterPrefs 12, userInstructions 7, i18n 5, activityLog 16, canvasSpreadsheet 19, canvasVersions 12, canvasWorkbook 6, dataParsers 18, fileExtraction 15, intentRouting 17, notificationPrefs 8, textDiff 7, columnFill 12, geminiQuota 9, openrouterCatalog 24, openrouterDecisions 20, openrouterImage 19, openRouterIntegration 21, openrouterRouting 19, openrouterSpeech 18, openrouterText 36, requestAttempt 13, userInstructions.providers 5.
- `node node_modules\vite\bin\vite.js build`: success (42 s), only the known >500 kB chunk warnings.
- All commands pinned the worktree in the same string; CWD echo verified before trusting results.

## Remaining concerns

- None blocking. Note for future translations: user-facing strings (errors, warnings, panel labels)
  intentionally remain in Portuguese, matching main's translation direction (part 1 translated
  comments/docs; UI copy is still pt-BR).
- `openrouterCatalog.js`'s `loadedAt` metadata (used by `loadedAtText`) exists only in memory per
  session, as documented; no persistence was added.
