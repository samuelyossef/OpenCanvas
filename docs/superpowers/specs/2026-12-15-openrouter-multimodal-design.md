# Multimodal OpenRouter integration and routing — Design

**Date:** 2026-12-15
**Status:** approved

## Intent

Turn OpenRouter from a single text-model field into a complete multimodal configuration. The user should choose models updated from the official catalog for each function of espaço.branco, with fallbacks and an explicit provider policy.

## Decisions made

- **Visual organization:** tabs per function — Chat, Canvas, Image, Voice and Decisions — with shared routing preferences.
- **Catalog:** models fetched dynamically from the official APIs, not a fixed list in the code.
- **Compatibility:** each function only shows and only sends requests to models with the required modality and route.
- **Persistence:** preferences in `localStorage`; keys stay masked and never enter the code or the build.
- **Execution:** the existing React/Vite frontend, using `fetch`, with no SDK or new backend.

## Goals

1. Keep the Gemini key and the OpenRouter key in the Models and routers section.
2. Show five tabs: **Chat**, **Canvas**, **Image**, **Voice** and **Decisions**.
3. In each tab, allow searching by name, ID or description; selecting the primary model; and adding, removing and reordering fallbacks.
4. Show capabilities, context and prices when available in the catalog.
5. Offer global provider preferences: automatic, price, throughput or latency; `order`, `only`, `ignore`, `allow_fallbacks`, `require_parameters`, `data_collection` and `zdr`.
6. In Chat Completions, offer `provider.max_price` per prompt, completion, image and request, and the `sort.partition: none` option when there are multiple models.
7. Use the correct native routes for each function, including editing with reference images and voice choice in TTS.
8. Migrate the old `openrouter/auto` preference to the primary model of Chat and Canvas without requiring a new configuration.
9. Keep the current behavior when there is no OpenRouter key.

## Non-goals

- Do not implement video generation, transcription, embeddings, reranking or voice cloning.
- Do not add a backend, database or user accounts.
- Do not replace the current Gemini selector with a universal configuration outside the OpenRouter tabs.
- Do not implement the Batch API, async jobs or partial image streaming in this stage.
- Do not present `:nitro`, `:floor` and `:exacto` as independent catalog entries; `:nitro`/`:floor` may be used as sorting shortcuts, with their extra charge explained.

## Anti-goals

- Do not send an image, PDF, audio or reference to a model that does not advertise that modality.
- Do not treat an image or TTS model as a chat model.
- Do not automatically activate a paid fallback when the person selected only free models without showing that behavior.
- Do not hide authentication, credit, privacy or incompatibility failures as if they were successes.
- Do not try every route indiscriminately to discover a model's capability.

## Functional architecture

### Functions and catalogs

| Tab | Output/route | Discovery | Minimum filters |
| - | - | - | - |
| Chat | text at `POST /api/v1/chat/completions` | `GET /api/v1/models?output_modalities=text` | models with text output |
| Canvas | text/structured JSON at `POST /api/v1/chat/completions` | same catalog | `structured_outputs` for recommended models |
| Image | image at `POST /api/v1/images` | `GET /api/v1/images/models` | editing requires `input_references` when there is a reference |
| Voice | audio at `POST /api/v1/audio/speech` | `GET /api/v1/audio/speech/models` | the chosen voice and format must be supported |
| Decisions | typed responses at `POST /api/v1/decisions` | `GET /api/v1/models?output_modalities=decisions` | input modality compatible with the request |

In addition, load `GET /api/v1/models?output_modalities=all` to meet the full-catalog discovery requirement. The tabs use the dedicated catalogs above because they correctly describe their routes and parameters. The selector shows only models valid for the function; the full catalog must not allow selecting embeddings, video or reranking for an incompatible function.

For Chat, mark models compatible with `tools` and `structured_outputs`. Do not hide models without those capabilities for simple chat, but warn when MCP tools or structured output are not supported. When running Canvas or MCP, allow choosing only models compatible with the current need.

For images, use `supported_parameters.input_references` and `input_modalities` to distinguish generation from editing. An edit must not silently fall back to a model that accepts only text. The interface must say so and allow selecting an editing model.

For TTS, get the voices and formats from the descriptors `output_modalities[type=speech].supported_parameters`. Offer `mp3`, `pcm` or `wav` only when advertised; prefer `mp3` when available. PCM must be wrapped in WAV for playback, using the model's rate when available. If the voice is unknown, allow manual entry with a warning; omit `voice` only when the model supports a default voice.

### Model preferences

Persist per function:

```js
{
  chat: { model: "openai/gpt-5.2", fallbacks: ["anthropic/claude-sonnet-4.5"] },
  canvas: { model: "anthropic/claude-sonnet-4.5", fallbacks: [] },
  image: { model: "google/gemini-2.5-flash-image", fallbacks: [], voice: null },
  speech: { model: "hexgrad/kokoro-82m", fallbacks: [], voice: "pf_dora", responseFormat: "mp3" },
  decisions: { model: "google/gemini-decision-1", fallbacks: [] }
}
```

The example shows the format, not a mandatory list of models. The old default model remains `openrouter/auto`; the first successful catalog run may suggest models but must never silently replace saved choices. If the selected model stops existing, keep it visible as "unavailable in the catalog" and require a choice before the next call.

### Global routing

```js
{
  sort: null | "price" | "throughput" | "latency",
  partition: "model" | "none",
  order: [],
  only: [],
  ignore: [],
  allowFallbacks: true,
  requireParameters: false,
  dataCollection: "allow" | "deny",
  zdr: false,
  maxPrice: { prompt: "", completion: "", image: "", request: "" }
}
```

- `order` and `sort` must not be sent together; `order` takes precedence in OpenRouter and the interface explains this.
- `only` and `ignore` are comma-separated slug lists, normalized and deduplicated.
- `require_parameters` and `max_price` are specific to Chat Completions in this scope and are not sent for Image, Voice or Decisions.
- `partition: none` applies only to the `models` array in Chat/Canvas; the default `model` keeps the primary model's priority.
- `allow_fallbacks` controls fallback between **providers**; it does not remove the configured fallback models.
- The panel explains that a model fallback can change the cost and that the model actually used comes back in the response.
- Offer a "Restore automatic routing" button, without deleting models or keys.

## Execution per function

### Chat and Canvas

`POST /api/v1/chat/completions` sends `model: primary` and, when there are fallbacks, `models: [primary, ...fallbacks]` with unique IDs. The array includes the primary because it is the documented format for Chat Completions. Show the effectively used `json.model` in the telemetry.

Preserve the existing Gemini ↔ OpenAI adaptation for messages, tools, JSON Schema and citations. Migrate the current search `plugins: [{ id: "web" }]` to `tools: [{ type: "openrouter:web_search", parameters: { engine: "exa" } }]`, which is the path recommended by the current documentation. Keep an explicit limit on search calls and show that the service has a separate cost. If the Chat endpoint rejects this tool, show the real error; do not silently revert to the obsolete plugin.

Before sending files, validate the selected model and all fallbacks against the required modalities. If no catalog is available, keep only the manually chosen model and report that compatibility could not be confirmed; never add incompatible fallbacks.

### Image

`POST /api/v1/images` receives `model`, `prompt`, `response_format: "b64_json"` and `input_references` when there is a previous image or attachments. Requesting base64 avoids temporary links in the local history. Read `data[0].b64_json`, `data[0].url` and `media_type`; if there is a URL, convert it to local data when possible and report when that is not possible.

Fallbacks are tried in order on the client, because the Images route accepts a `model`, not Chat's `models` array. Try the next model only on routing, unavailability, limit, moderation or capacity errors (`400`, `402`, `403`, `404`, `408`, `409`, `413`, `422`, `429`, `5xx`). Never retry after cancellation. Show which model produced the image.

Before each attempt, exclude models without reference support when the request is an edit. Each model's capability must be checked before any additional upload; the same payload already loaded in memory may be reused without a new conversion.

### Voice

`POST /api/v1/audio/speech` receives `model`, `input`, `voice` when applicable, and `response_format`. Prefer audio bytes; do not use `output_delivery: "url"`, to avoid unnecessary remote storage. Return an Object URL compatible with the current player, wrapping raw PCM in WAV when needed.

Fallbacks are tried on the client under the same error policy as the image, filtering first by the required voice and format. If the chosen voice does not exist in the next model, do not silently replace the voice. If there is no compatible fallback, show an error and suggest choosing another voice/model. The name of the model used is included in the response to the caller.

### Decisions

`POST /api/v1/decisions` receives `model`, `questions` and `state`, using the same typed contract as the current function. Convert the Gemini `inputBlocks` into text and OpenRouter parts (`image_url`, `input_audio`, `video_url`, `file`). The current questions use only `choice`, `score` and `noul`, compatible with the API.

Fallbacks are tried on the client because the Decisions route uses a `model`. Models that do not support all the media types of the request are skipped before sending. If all models fail, return `null`, preserving the local-rules decision. On `AbortError`, propagate the cancellation.

## Security, costs and errors

- The key appears only in `Authorization: Bearer`; never in a URL, logs, status text or catalog persistence.
- Do not print full payloads containing keys or personal data.
- Show the input/output price per million tokens when the catalog provides those fields. For images and voice, use the units supplied by the dedicated catalogs.
- `max_price` applies only to the documented units. The panel must not suggest that it limits the whole cost of a session.
- The preference text explains the difference between `data_collection: deny` (do not train on the data) and `zdr: true` (no retention).
- Invalid authentication (`401`) stops the attempts and tells the person to review the key; do not try all fallbacks with the same invalid credential.
- Cancellation respects the `AbortSignal` on all routes and stops new attempts.
- The catalog has an in-memory cache per session and a visible timestamp, with an "Update models" button. Do not save extensive catalogs in `localStorage`.

## Approaches considered

1. **Per-function tabs with global routing (chosen):** five native routes and one shared policy adapter. It keeps the interface simple and the capabilities explicit.
2. **Stacked cards with per-function policy:** more flexible for exceptions, but it would duplicate controls and make a coherent policy harder to maintain.
3. **Central catalog separate from the assignments:** better for exploration, but it would require more navigation and lose the function's context during selection.
4. **Only extend the current field for Chat Completions:** cheaper, but it would not serve Image, Voice and Decisions and was rejected.

## Technical decisions left to the implementer

- Exact names of internal modules, as long as they are separated by responsibility: preferences, catalog, routing, multimodal APIs and selection components.
- Virtualization or windowing of the list if the number of models hurts responsiveness; no new dependency just for that.
- Short badge text and grouping of advanced details, respecting the current visual style.
- Maximum number of fallbacks per function: up to **3**, to keep costs and latency predictable.
- Web search limit: `max_uses: 3` and `max_results: 5`, editable later if needed.

## Acceptance criteria

- The catalog returns all models and filters them per function without losing catalog variants such as `:free`.
- Each tab saves a primary and up to three fallbacks; the order is respected.
- Chat and Canvas send the correct `models` and preferences, showing the model used.
- Image generates and edits through `/images`, without sending a reference to incompatible models.
- TTS lists real voices and formats and produces audio playable through `/audio/speech`.
- Decisions uses `/decisions`, answers in the current format and falls back to local rules only when necessary.
- Global routing does not send fields unsupported by each API.
- Retired models, incompatible voice, missing key, `401`, `429` and cancellation produce explicit and safe behavior.
- Without an OpenRouter key, all Gemini paths remain as they were.
- Unit tests cover filters, migration, request bodies, fallbacks and cancellation; the production build finishes without errors.

## Official references consulted

- [Models](https://openrouter.ai/docs/guides/overview/models)
- [Model variants](https://openrouter.ai/docs/guides/routing/model-variants/overview)
- [Model fallbacks](https://openrouter.ai/docs/guides/routing/model-fallbacks)
- [Provider routing](https://openrouter.ai/docs/guides/routing/provider-selection)
- [Image Generation](https://openrouter.ai/docs/guides/overview/multimodal/image-generation)
- [Text-to-Speech](https://openrouter.ai/docs/guides/overview/multimodal/tts)
- [Multimodal Decisions](https://openrouter.ai/docs/guides/community/multimodal-decisions)
- [Web Search server tool](https://openrouter.ai/docs/guides/features/server-tools/web-search)
