# SDD ledger — plan: docs/superpowers/plans/2026-12-15-openrouter-multimodal.md

Setup ruling: work in current directory because `espaco-branco-mvp` is not a Git repository; the plan forbids initializing Git. No worktree or Git commit is possible. Review packages will use explicit baseline copies rather than Git diffs.
Baseline: `npm test` → 12/12 passing.
Existing work discovered: OpenRouter preferences/catalog/routing/UI, text/image/speech integration already present. Preserve and audit it rather than rewriting from scratch.

## Pre-flight scan

| Tasks | Interface/file relationship | Finding / ruling |
| - | - | - |
| 1 → 2 | preferences/routing consumed by text | Existing implementation uses `getFunctionPrefs`, `getOpenRouterPrefs`, `buildProvider`; plan names differ. Ruling: preserve existing public interfaces and add only missing contracts instead of renaming modules. Cost if wrong: duplicated stores and inconsistent runtime. |
| 1 → 3 | image catalog/fallback | Existing image implementation partially meets task; must filter all candidates, handle `401` specially, and test payload/fallback. Ruling: audit first, minimal corrections. Cost if wrong: incompatible edit model or unnecessary paid requests. |
| 1 → 4 | speech catalog/fallback | Existing TTS uses primary only and defaults mp3. Ruling: add catalog-driven validation/fallback while preserving player string return. Cost if wrong: voice mismatch or unplayable audio. |
| 1 → 5 | decisions | Existing Decisions still Gemini-only. Ruling: implement adapter and integration against existing question/answer parsing. Cost if wrong: routing silently remains Gemini despite selected OpenRouter model. |
| 1 → 6 | UI | Existing `OpenRouterRoutingPanel` supplies five tabs and global routing; no need to create duplicate panels. Ruling: improve this component and credential refresh in place. Cost if wrong: duplicated preferences UI. |
| 2 → 7 | text/web search | Existing `openrouter:web_search` uses only engine exa. Ruling: add `max_uses: 3`, `max_results: 5` as specified, no deprecated plugin. Cost if wrong: unbounded search costs. |
| 3,4,5 → 7 | media/decisions contracts | Existing files differ from planned module names. Ruling: keep cohesive existing `openrouter.js` rather than split purely for naming; add Decisions module if needed. Cost if wrong: unnecessary regression in working image/TTS code. |
| Task 1 own text | new tests vs existing test files | Plan paths are stale. Ruling: colocate new tests in `src/**/*.test.js` consistent with current suite and expand `npm test` to include them; do not delete existing tests. Cost if wrong: baseline tests silently omitted. |
| Task 3 own text | image API | Existing endpoint and base64 behavior correct. Ruling: preserve, add response URL support and full candidate filtering/fallback policy only where needed. Cost if wrong: scope churn. |
| Task 4 own text | speech API return | Existing player expects string. Ruling: preserve string return from `callGeminiTTSAPI`; no object return migration. Cost if wrong: broken audio player. |
| Task 5 own text | `401` behavior | Spec says `401` interrupts; local rules fallback applies only after other recoverable failures. Ruling: propagate `401`, return null after all compatible candidates fail for other reasons. Cost if wrong: invalid credentials silently hidden. |
| Task 6 own text | model selection | Existing component allows selecting Canvas models without structured outputs with warning. Spec requires only compatible models when executing. Ruling: keep visibility with warning but filter execution candidates by current requirements. Cost if wrong: structured JSON failures. |
| All tasks | commit steps | No Git repository. Ruling: no commits or Git initialization; store test evidence and reviews in this ledger. Cost if wrong: violates explicit user/project instruction. |

## Execution updates

Ruling: the user explicitly requested commits to `https://github.com/samuelyossef/openconvas.git`, superseding the earlier no-Git constraint. Git was initialized without overwriting local files; remote `main` is tracked as `origin/main`. Future tasks may be committed after independent review.
Concurrency: another process committed `5ba826c` during setup; my cleanup commit is `4704a9d`, pushed and verified on remote. Uncommitted Task 1 changes were not included in that push.
Task 1: implementer reported DONE_WITH_CONCERNS due to concurrent file edits and normalized speech shape. Concerns are observations/integration notes, not a request to stop; independent review dispatched. No implementer-created Git commit exists.
Task 1: controller revalidation after concurrency — `npm test` → **71/71 passing**; `git diff --check` on Task 1 files passed (only CRLF warnings).
Task 1: unrelated current edits in `ModelsRoutersPanel.jsx` and `gemini.js` are excluded from the Task 1 review package and must not be committed as Task 1 work.
Concurrency update: another process pushed `2493446`, `b90d49b`, `d21a4dd` and `4055d9e` on `main`, covering UI, Gemini fallbacks and a first Decisions integration. These commits are preserved; later tasks will audit them instead of reimplementing blindly.
Task 1 review: spec compliant, quality Approved, no Critical findings. `openrouterPrefs.test.js` was not an omitted new file: it already existed unchanged in base `5ba826c`; reviewer read it and ran its 12 tests separately. Complete package regenerated with this note.
Task 1: Ruling: transport errors without HTTP `status` remain non-retryable — the approved brief explicitly enumerates retryable statuses and says otherwise stop; changing it would alter the contract, not fix a defect. Cost if wrong: a transient network failure will not consume later model fallbacks.
Task 1: ⚠️ provider flags resolved against current call sites: text Chat/Canvas use `chat: true`; image, speech and Decisions use `providerFor` with `chat: false`. Future integrations must preserve this.
Task 1: ⚠️ suite evidence refreshed: focused prefs/catalog/routing run passed 53/53 and `npm run build` passed. A concurrent `canvasVersions.test.js` initially failed while its implementation was being written; the export appeared immediately afterward without controller edits. Full-suite revalidation is required before the task commit.
Task 1: minor (deferred): shallow `resetRouting` shares `DEFAULT_ROUTING.maxPrice`; add tests for forced `loadedAt` refresh and duplicate `modelIds`; triage in final review.
Task 1: final controller verification — `npm test` → **93/93 passing** after the concurrent Canvas implementation settled; `npm run build` → **passed**, chunk-size warnings only.

## Conclusão (thread "Concluir OpenRouter e posição das chaves")

- Plano ajustado em vez de duplicar: `OpenRouterRoutingPanel` já reúne seletor de modelo, fallbacks e roteamento avançado. Não foram criados `OpenRouterModelPicker` nem `OpenRouterRoutingSettings`; a Task 6 é coberta pelo painel existente.
- Testes de contrato HTTP em `src/services/openRouterIntegration.test.js` (chat, busca, 401, cancelamento, Decisions, imagem e voz). Os testes ficam em `src/**`, que é o glob do `npm test`.
- Correções: busca com `max_uses: 3` e `max_results: 5`; Decisions com no máximo 1 + 3 candidatos; 401 nas Decisions não cai para as regras locais; voz com fallbacks e checagem de voz/formato no catálogo; imagem sem candidatos fora do catálogo ou sem entrada de referência; Canvas sem fallbacks sem saída estruturada.
- Posição das chaves: Gemini e OpenRouter ficam logo abaixo de "Modelo de texto padrão" e antes de "Modelo de imagem padrão". As abas Gemini/OpenRouter foram removidas, pois separavam os dois formulários.
- Limitação: a busca no catálogo e os testes de UI do plano não têm teste automatizado de componente; a verificação de UI foi feita no navegador (ordem das seções, sem erros de página).
