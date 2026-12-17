# Task 1 — Preferences, catalog and routing policy — Report

**Task:** `2026-12-15-openrouter-multimodal-task-1-brief.md`
**Executor:** subagent (this session) · **No Git** (the directory is not a repository; nothing was committed or initialized)
**Final status:** DONE_WITH_CONCERNS (see "Concurrent work" and "Decisions and assumptions")

## Final verification

| Step | Result |
|---|---|
| `npm test` (after the `test` script → `node --test "src/**/*.test.js"`) | **71 tests, 71 pass, 0 fail** |
| Per file | canvasSpreadsheet 18 · openrouterRouting 19 · openrouterCatalog 22 · openrouterPrefs 12 |
| `npm run build` | **OK** (`✓ built in ~35–40s`; only pre-existing chunk > 500 kB warnings) |
| Focused tests (pre-implementation, RED) | 15 failures for missing behavior, not for syntax |
| Focused tests (post-implementation, GREEN) | 53/53 across the task's three files |

Baseline (without my changes, 20 tests passing): canvasSpreadsheet + legacy routing. No existing test was removed or weakened; the 6 legacy routing tests remain intact and passing.

## TDD cycle

### Step 1 — tests written before the implementation
- `src/config/openrouterPrefs.test.js` (new, 12 tests): legacy migration `openrouter/auto` → Chat/Canvas; saved legacy model; an explicit choice is not overwritten; malformed JSON → safe preferences; valid JSON with an unexpected shape (`42`, `"text"`, `[1,2,3]`, `null`) → safe; sanitization of fallbacks read from storage (strings, unique, no primary, max 3); `setFunctionPrefs` caps at 3 unique and does not repeat the primary; independent fallbacks per function; speech extras (`voice`/`responseFormat`) preserved; `setRouting` normalizes and `order` suppresses `sort`; `resetRouting` restores `DEFAULT_ROUTING` without deleting models; `OPENROUTER_FUNCTIONS`/`DEFAULT_FUNCTION_PREFS` exposed. Uses in-memory `localStorage` (`globalThis.window`), no real browser.
- `src/services/openrouterCatalog.test.js` (created by me; later **merged** with concurrent work — see the section below): endpoints (`output_modalities=all`, `/images/models`, `/audio/speech/models`, `?output_modalities=text`), in-memory cache with reuse and `force` reloading, `loadedAt` visible on the returned array, error on `!res.ok` with status, `Authorization: Bearer` only when `apiKey` is provided (never in the URL; absent without a key), `fetchAllCatalogs` (all+image+speech in parallel), normalization of string/object modalities, typed `supported_parameters` → strings, `speech` descriptor (`voice.values`, `response_format.values`), tolerance of `null` input, `supportsVoice`/`supportsResponseFormat`, `isChatCompatible`/`supportsStructured`/`supportsImageEdit`, `searchModels`. `fetch` is mocked; no test touches the network.
- `src/services/openrouterRouting.test.js` (extended, 6 original tests preserved): `buildModelFields` caps at 3; `data_collection`/`zdr`/`allow_fallbacks` serialized; `order` suppresses `sort` even with `partition: "none"`; `runWithModelFallback` — exact result of the request, skipping of incompatible candidates (they do not enter `attempts`), 401 and AbortError propagate without trying the next, 429 tries the next, `400/402/403/404/408/409/413/422/429` and retryable 5xx, 418 stops the chain, the last error is thrown when nothing works, without `isCompatible` it tries all, and with no usable candidate it throws its own error (`NO_COMPATIBLE_MODEL`).

### Step 2 — observed RED
`node --test src/config/openrouterPrefs.test.js src/services/openrouterCatalog.test.js src/services/openrouterRouting.test.js`

Result: **35 tests, 20 pass, 15 fail** — all failures for missing behavior (nonexistent exports `runWithModelFallback`/`supportsVoice`/`supportsResponseFormat`/`fetchAllCatalogs`, `loadedAt` missing, fallbacks without the cap of 3, typed `supported_parameters` not normalized, `Authorization` missing, etc.). No syntax-error failure. (Detail: the import failure in `openrouterRouting.test.js` brings down the whole file in the RED; after implementation the 6 legacy tests + 13 new ones pass.) One initial failure was an error in my test (`"imagem"` vs `"imagens"`), fixed before implementing.

### Step 3 — minimal implementation
- `openrouterRouting.js`: +`MAX_FALLBACKS = 3` (applied in `buildModelFields`), `isRetryableStatus()`, `runWithModelFallback({ modelIds, request, isCompatible, signal })`. `buildProvider` unchanged (`order` already suppressed `sort`; `require_parameters`/`max_price` already went only to Chat/Canvas).
- `openrouterPrefs.js`: tolerant reading (`asPlainObject`/`asString`), fallbacks sanitized on read and on write (unique, no primary, max 3), malformed JSON/unexpected shape → safe preferences, `order` suppresses `sort` also on read, `import` with the `.js` extension (Node ESM). Existing APIs and exports preserved.
- `openrouterCatalog.js`: `fetchCatalog` accepts `{ signal, force, apiKey }` (the key only in the `Authorization: Bearer` header, never in the URL/cache/log); in-memory cache with `loadedAt` (ISO) attached to the returned array; `fetchAllCatalogs` (all+image+speech in parallel); normalization of string/object modalities, typed `supported_parameters` (`{type|name|id}`), `speech` descriptor → `{ voiceValues, responseFormatValues }`; new helpers `supportsVoice`/`supportsResponseFormat` (no declared restriction ⇒ accepts any value). **Preserved intact**: `formatModelPrice` (concurrent work, see below), `searchModels`, `isChatCompatible`, `supportsStructured`, `supportsImageEdit`, the signature of `fetchCatalog(kind, { signal, force })`, the endpoints (including the legacy `decisions`).
- `package.json`: `"test"` → `node --test "src/**/*.test.js"` (covers `src/lib`, `src/services`, `src/config`; verified on Windows/PowerShell; exit 0).

### Step 4 — full suite and build
`npm test` → 71/71 pass. `npm run build` → success. Wrap-up: 6 legacy routing tests + 12/14 pre-existing canvas tests remain valid.

### Step 5 — self-review against the baseline (`docs/superpowers/plans/baselines/2026-12-15-openrouter-task-1/`)
Diff checked file by file (`git --no-index`):
- `openrouterRouting.js`: additions only (`MAX_FALLBACKS`, `isRetryableStatus`, `runWithModelFallback`, slice in `buildModelFields`). No removals.
- `openrouterPrefs.js`: internal refactor of reading/writing; exports and persisted format unchanged; legacy behavior kept (verified by the legacy and new tests).
- `openrouterCatalog.js`: additions plus more tolerant normalization; `fetchCatalog` stays compatible (the new `apiKey` is optional); `speech` changed from a "raw descriptor" to `{ voiceValues, responseFormatValues }` — an **internal breaking change**, but no consumer in the repository used `.speech` (verified by grep), and the brief requires handling `voice.values`/`response_format.values`.
- `openrouterRouting.test.js`: only +1 import line and new tests appended.
- `package.json`: only the `test` line.
- New: `openrouterPrefs.test.js`, `openrouterCatalog.test.js`.
- `src/lib/canvasSpreadsheet.test.js`, `openrouter.js`, `gemini.js`, UI: **untouched**.

## Concurrent work (important)
During execution, **another process edited this workspace** (not me, and I was not told):
- It created `src/services/openrouterCatalog.test.js` (4 tests for `formatModelPrice`) and added `formatModelPrice` to `openrouterCatalog.js` — **it overwrote my `openrouterCatalog.test.js`** minutes after I created it. I detected this because the file changed content/timestamp between two of my commands.
- It flipped `package.json` (including `openrouterCatalog.test.js` in the `test` script) and then reverted it to the original.
- `openrouterPrefs.js` had its mtime changed without a content change.

Action taken: I **preserved all of the other work** — `formatModelPrice` kept intact in `openrouterCatalog.js` and the 4 price tests kept at the top of `openrouterCatalog.test.js`, with my 18 tests appended below. My `test` script with the glob supersedes the temporary manual addition (`src/**/*.test.js` includes the other session's file). No third-party file was reverted. Residual risk: if the concurrent session is still active, the two can collide again in `package.json`/`openrouterCatalog.*` — see Concerns.

## Decisions and assumptions
1. **`apiKey` only via the option** `{ apiKey }` of `fetchCatalog`/`fetchAllCatalogs` — I do not read `localStorage` inside the catalog (the module stays pure/testable in Node). The caller decides to pass `getOpenRouterApiKey()`. The key never enters the URL, body or cache.
2. **Errors without `status`** (e.g. a network failure of `fetch`) are treated as **non-retryable** — a literal reading of "Retry ... otherwise stop". Errors with `status` in {400,402,403,404,408,409,413,422,429} or 5xx try the next candidate; the rest end the chain. 401/AbortError never try the next.
3. **Pre-existing AbortError** (`signal.aborted` before calling `request`): throws `AbortError` without calling `request` or counting an attempt.
4. **`attempts`** = the candidates actually called (incompatible ones excluded), including the one that eventually succeeded.
5. **`loadedAt`** is attached as a property of the array returned by the cache (ISO string); the cache stays in memory only, nothing goes to `localStorage` (a test guarantees this).
6. **`supported_parameters`/`output_modalities`**: object descriptors accept `type` (modalities) and `type|name|id` (parameters); objects without a recognized key are discarded. Values are deduplicated.
7. **`order` suppresses `sort` also on reading** saved preferences (before, it only applied on writing/serialization).
8. `speech` normalized to `{ voiceValues, responseFormatValues }`; no descriptor ⇒ `null` (as before).
9. No compatible candidate: throws an `Error` with `code: "NO_COMPATIBLE_MODEL"`.

## Files changed/created
| File | Action |
|---|---|
| `src/config/openrouterPrefs.js` | mod (`.js` imports, hardened reading, cap of 3, html) |
| `src/config/openrouterPrefs.test.js` | **new** |
| `src/services/openrouterCatalog.js` | mod (normalization, cache+loadedAt, optional auth, `fetchAllCatalogs`, voice/format helpers; the third party's `formatModelPrice` preserved) |
| `src/services/openrouterCatalog.test.js` | **new** + merged with the third party's pre-existing tests |
| `src/services/openrouterRouting.js` | mod (+`MAX_FALLBACKS`, +`runWithModelFallback`, +`isRetryableStatus`) |
| `src/services/openrouterRouting.test.js` | mod (import + 13 new tests; 6 legacy intact) |
| `package.json` | mod (`test` → glob `src/**/*.test.js`) |

## Concerns
- **Concurrent session active** in the same directory: mutual edits already happened (overwrite of my test, flip of `package.json`). If the other session is still running, it may overwrite my version of `package.json` (losing the `npm test` glob) or of `openrouterCatalog.*`. I recommend that the orchestrator serialize the work or isolate it in worktrees, and revalidate `npm test` at the end.
- **`fetchAllCatalogs` and `supportsVoice`/`supportsResponseFormat` are new APIs with no UI consumer yet** — the UI/integration task (gemini.js/panel) will need to wire them; until then they are new code covered only by unit tests.
- **Network errors without `status`** stop the chain (assumption no. 2). If the desired behavior is to treat them as retryable, changing `isRetryableStatus` and the corresponding tests is trivial.
- **`speech` changed shape** (raw descriptor → `{ voiceValues, responseFormatValues }`): safe today (zero consumers), but documented for whoever integrates the voice task.
- `npm run build` shows chunk > 500 kB warnings (pre-existing) and a PowerShell encoding warning in the pipeline; none of this blocks.
- No Git in this directory: there is no commit; the reference diff is against `docs/superpowers/plans/baselines/2026-12-15-openrouter-task-1/`.

## Orchestrator addendum — review and Git

- The user's later request authorized Git and commits to `https://github.com/samuelyossef/openconvas.git`; the restriction above is superseded.
- Independent review: spec compliant and quality **Approved**, with no Critical findings.
- `src/config/openrouterPrefs.test.js` was already in the base commit `5ba826c` and unchanged in the final diff; the reviewer read it and ran it separately (12/12). The package was regenerated with this explicit caveat.
- Ruling: transport errors without `status` remain non-retryable because the brief requires retry only on the enumerated statuses and says "otherwise stop". Changing that would require altering the approved contract and its tests.
- The current call sites were verified: Chat/Canvas use `buildProvider(..., { chat: true })`; Image, Voice and Decisions go through the adapter with `chat: false`. Keeping that separation is an acceptance criterion for the following integrations.
- Controller verification after the concurrency: 53/53 focused tests and `npm run build` successful. A transient failure of the global suite came from `canvasVersions.test.js`, unrelated work that was being edited by another process; no file from that work is part of the Task 1 commit.
