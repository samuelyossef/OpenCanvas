# SDD ledger — plan: docs/superpowers/plans/2026-12-15-openrouter-multimodal.md

Setup ruling: work in the current directory because `espaco-branco-mvp` is not a Git repository; the plan forbids initializing Git. No worktree or Git commit is possible. Review packages will use explicit baseline copies rather than Git diffs.
Baseline: `npm test` → 12/12 passing.
Existing work discovered: OpenRouter preferences/catalog/routing/UI, and text/image/speech integration already present. Preserve and audit it rather than rewriting from scratch.

## Pre-flight scan

| Tasks | Interface/file relationship | Finding / ruling |
| - | - | - |
| 1 → 2 | preferences/routing consumed by text | The existing implementation uses `getFunctionPrefs`, `getOpenRouterPrefs`, `buildProvider`; the plan names differ. Ruling: preserve the existing public interfaces and add only the missing contracts instead of renaming modules. Cost if wrong: duplicated stores and inconsistent runtime. |
| 1 → 3 | image catalog/fallback | The existing image implementation partly meets the task; it must filter all candidates, handle `401` specially, and test payload/fallback. Ruling: audit first, minimal corrections. Cost if wrong: incompatible edit model or unnecessary paid requests. |
| 1 → 4 | speech catalog/fallback | The existing TTS uses only the primary and defaults to mp3. Ruling: add catalog-driven validation/fallback while preserving the player's string return. Cost if wrong: voice mismatch or unplayable audio. |
| 1 → 5 | decisions | Decisions is still Gemini-only. Ruling: implement an adapter and integrate it against the existing question/answer parsing. Cost if wrong: routing silently stays on Gemini despite the selected OpenRouter model. |
| 1 → 6 | UI | The existing `OpenRouterRoutingPanel` provides five tabs and global routing; there is no need to create duplicate panels. Ruling: improve this component and the credential refresh in place. Cost if wrong: duplicated preferences UI. |
| 2 → 7 | text/web search | The existing `openrouter:web_search` uses only the exa engine. Ruling: add `max_uses: 3`, `max_results: 5` as specified, with no deprecated plugin. Cost if wrong: unbounded search costs. |
| 3,4,5 → 7 | media/decisions contracts | Existing files differ from the planned module names. Ruling: keep the cohesive existing `openrouter.js` rather than split it purely for naming; add a Decisions module if needed. Cost if wrong: unnecessary regression in the working image/TTS code. |
| Task 1 own text | new tests vs existing test files | Plan paths are stale. Ruling: colocate new tests in `src/**/*.test.js`, consistent with the current suite, and expand `npm test` to include them; do not delete existing tests. Cost if wrong: baseline tests silently omitted. |
| Task 3 own text | image API | The existing endpoint and base64 behavior are correct. Ruling: preserve them, and add response URL support and the full candidate filtering/fallback policy only where needed. Cost if wrong: scope churn. |
| Task 4 own text | speech API return | The existing player expects a string. Ruling: preserve the string return from `callGeminiTTSAPI`; no object-return migration. Cost if wrong: broken audio player. |
| Task 5 own text | `401` behavior | The spec says `401` interrupts; local rules apply fallback only after other recoverable failures. Ruling: propagate `401`, and return null after all compatible candidates fail for other reasons. Cost if wrong: invalid credentials silently hidden. |
| Task 6 own text | model selection | The existing component allows selecting Canvas models without structured outputs, with a warning. The spec requires only compatible models when executing. Ruling: keep the visibility with the warning, but filter execution candidates by the current requirements. Cost if wrong: structured JSON failures. |
| All tasks | commit steps | No Git repository. Ruling: no commits or Git initialization; store test evidence and reviews in this ledger. Cost if wrong: violates an explicit user/project instruction. |

## Execution updates

Ruling: the user explicitly requested commits to `https://github.com/samuelyossef/openconvas.git`, superseding the earlier no-Git constraint. Git was initialized without overwriting local files; the remote `main` is tracked as `origin/main`. Future tasks may be committed after independent review.
Concurrency: another process committed `5ba826c` during setup; my cleanup commit is `4704a9d`, pushed and verified on the remote. Uncommitted Task 1 changes were not included in that push.
Task 1: the implementer reported DONE_WITH_CONCERNS due to concurrent file edits and a normalized speech shape. The concerns are observations/integration notes, not a request to stop; an independent review was dispatched. No implementer-created Git commit exists.
Task 1: controller revalidation after concurrency — `npm test` → **71/71 passing**; `git diff --check` on the Task 1 files passed (only CRLF warnings).
Task 1: unrelated current edits in `ModelsRoutersPanel.jsx` and `gemini.js` are excluded from the Task 1 review package and must not be committed as Task 1 work.
Concurrency update: another process pushed `2493446`, `b90d49b`, `d21a4dd` and `4055d9e` on `main`, covering UI, Gemini fallbacks and a first Decisions integration. These commits are preserved; later tasks will audit them instead of reimplementing blindly.
Task 1 review: spec compliant, quality Approved, no Critical findings. `openrouterPrefs.test.js` was not an omitted new file: it already existed unchanged in base `5ba826c`; the reviewer read it and ran its 12 tests separately. The complete package was regenerated with this note.
Task 1: Ruling: transport errors without an HTTP `status` remain non-retryable — the approved brief explicitly enumerates the retryable statuses and says otherwise stop; changing it would alter the contract, not fix a defect. Cost if wrong: a transient network failure will not consume later model fallbacks.
Task 1: ⚠️ provider flags resolved against current call sites: text Chat/Canvas use `chat: true`; image, speech and Decisions use `providerFor` with `chat: false`. Future integrations must preserve this.
Task 1: ⚠️ suite evidence refreshed: the focused prefs/catalog/routing run passed 53/53 and `npm run build` passed. A concurrent `canvasVersions.test.js` initially failed while its implementation was being written; the export appeared immediately afterward without controller edits. A full-suite revalidation is required before the task commit.
Task 1: minor (deferred): the shallow `resetRouting` shares `DEFAULT_ROUTING.maxPrice`; add tests for a forced `loadedAt` refresh and duplicate `modelIds`; triage in the final review.
Task 1: final controller verification — `npm test` → **93/93 passing** after the concurrent Canvas implementation settled; `npm run build` → **passed**, with chunk-size warnings only.

## Conclusion (thread "Concluir OpenRouter e posição das chaves")

- The plan was adjusted instead of duplicated: `OpenRouterRoutingPanel` already brings together the model selector, fallbacks and advanced routing. `OpenRouterModelPicker` and `OpenRouterRoutingSettings` were not created; Task 6 is covered by the existing panel.
- HTTP contract tests in `src/services/openRouterIntegration.test.js` (chat, search, 401, cancellation, Decisions, image and voice). The tests live in `src/**`, which is the glob used by `npm test`.
- Fixes: search with `max_uses: 3` and `max_results: 5`; Decisions with at most 1 + 3 candidates; 401 in Decisions does not fall back to the local rules; voice with fallbacks and voice/format checks against the catalog; image with no candidates outside the catalog or without a reference input; Canvas without fallbacks and without structured output.
- Key position: Gemini and OpenRouter sit just below "Default text model" and before "Default image model". The Gemini/OpenRouter tabs were removed because they separated the two forms.
- Limitation: the catalog search and the plan's UI tests have no automated component test; UI verification was done in the browser (section order, no page errors).
