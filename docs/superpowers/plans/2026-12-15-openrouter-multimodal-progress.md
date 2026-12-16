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
