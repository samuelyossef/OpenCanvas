# OpenRouter multimodal e roteamento — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Configurar e executar modelos OpenRouter por função — Chat, Canvas, Imagem, Voz e Decisions — com catálogo atualizado, fallbacks e roteamento global de provedores.

**Architecture:** Adicionar módulos pequenos para preferências, descoberta de modelos, política de provedor e APIs multimodais. Manter o adaptador Gemini↔OpenAI existente, integrando cada chamada à sua rota documentada. Introduzir testes com `node:test` e mock de `fetch`, sem backend ou dependências de produção.

**Tech Stack:** React 18, JSX, Vite 5, Tailwind CSS 4, OpenRouter HTTP API, Node.js built-in test runner

**Spec:** `docs/superpowers/specs/2026-12-15-openrouter-multimodal-design.md`

## Global Constraints

- Usar `GET /api/v1/models?output_modalities=all` para descoberta completa e os catálogos dedicados para as rotas de Imagem e Voz.
- Chat e Canvas usam `POST /api/v1/chat/completions`; Imagem usa `POST /api/v1/images`; Voz usa `POST /api/v1/audio/speech`; Decisions usa `POST /api/v1/decisions`.
- Cada função salva um modelo principal e até **3** fallbacks, com IDs únicos.
- Manter compatibilidade com a preferência antiga `openrouter/auto` e com todos os caminhos Gemini quando não houver chave OpenRouter.
- Não enviar anexos ou referências a modelos sem as modalidades necessárias.
- Não enviar `require_parameters` ou `max_price` para Imagem, Voz ou Decisions.
- Não armazenar chaves no código, em logs, em URLs ou no catálogo; permanecem no `localStorage` e no header `Authorization`.
- Não adicionar backend, SDK, conta de usuário, vídeo, transcrição, embeddings, reranking ou clonagem de voz.
- Migrar busca para `openrouter:web_search` com `engine: "exa"`, `max_uses: 3`, `max_results: 5`; não reverter silenciosamente ao plugin obsoleto.
- Não repetir chamadas após cancelamento; `401` interrompe fallbacks.
- Não inicializar Git neste diretório; ele não é repositório. Cada etapa registra verificação sem commit.

## Review Focus

- Modelo salvo que desapareceu do catálogo: deve aparecer como indisponível e exigir escolha antes da chamada.
- Fallback de edição que não aceita imagem ou de TTS que não aceita a voz/formato: deve ser ignorado antes do envio.
- `401` ou cancelamento durante uma tentativa: nenhum modelo adicional deve ser chamado.
- Sem chave OpenRouter: chamadas Gemini e TTS Nano Banana devem manter o comportamento anterior.
- Lista extensa ou resposta de catálogo inválida: a interface deve permanecer utilizável e exibir erro recuperável.

---

## Estrutura de arquivos

- `src/config/openRouterPrefs.js`: preferências versionadas, migração, roteamento e seleção por função.
- `src/services/openRouterCatalog.js`: descoberta, cache de sessão, filtros e metadados.
- `src/services/openRouterRouting.js`: serialização de `provider`, política de fallbacks e cancelamento.
- `src/services/openrouter.js`: adaptador de texto existente, server tool e resposta convertida.
- `src/services/openRouterMedia.js`: geração/edição de imagens e TTS.
- `src/services/openRouterDecisions.js`: payload e execução de Decisions.
- `src/components/OpenRouterModelPicker.jsx`: busca, seleção e lista ordenada de fallbacks.
- `src/components/OpenRouterRoutingSettings.jsx`: preferências globais e explicações.
- `src/components/ModelsRoutersPanel.jsx`: abas, credenciais e composição dos novos controles.
- `src/services/gemini.js`: integração das cinco rotas sem alterar o caminho Gemini.
- `tests/*.test.js`: testes unitários e de contrato HTTP, executáveis sem navegador ou chave real.

### Task 1: Preferências, catálogo e política de roteamento

**Files:**
- Create: `src/config/openRouterPrefs.js`
- Create: `src/services/openRouterCatalog.js`
- Create: `src/services/openRouterRouting.js`
- Create: `tests/openRouterPrefs.test.js`
- Create: `tests/openRouterCatalog.test.js`
- Create: `tests/openRouterRouting.test.js`
- Modify: `package.json`

**Interfaces:**
- Consumes: `getOpenRouterModel()` e `setOpenRouterModel()` de `src/config/apiKey.js`.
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

- [ ] **Step 1: Criar testes RED para migração, descoberta e serialização**

Em `tests/openRouterPrefs.test.js`, usar `node:test`, `assert/strict` e um `localStorage` em memória. Asserts mínimos:
- preferência antiga migra `openrouter/auto` para Chat e Canvas;
- cada função aceita no máximo 3 fallbacks únicos;
- alterações de uma função não alteram outra;
- JSON inválido retorna preferências seguras.

Em `tests/openRouterCatalog.test.js`, mockar `global.fetch` e verificar:
- `output_modalities=all` é solicitado;
- os endpoints `/images/models` e `/audio/speech/models` são usados;
- texto, imagem, speech e decisions são filtrados por saída;
- cache é reutilizado e `force: true` recarrega;
- edição sem `input_references` e voz/formato incompatíveis são excluídos;
- erro de rede é propagado sem armazenar catálogo parcial.

Em `tests/openRouterRouting.test.js`, verificar:
- `order`, `only`, `ignore`, `allow_fallbacks`, `data_collection` e `zdr` são enviados nas rotas;
- `order` suprime `sort`;
- Chat/Canvas recebe `require_parameters`, `max_price` e `sort.partition` apenas quando aplicável;
- Imagem/Voz/Decisions não recebe `require_parameters` ou `max_price`;
- `401` e `AbortError` não fazem nova tentativa;
- `429` chama o próximo modelo compatível e devolve `result.model` e `result.attempts`.

- [ ] **Step 2: Executar os testes e observar RED**

Run: `node --test tests/openRouterPrefs.test.js tests/openRouterCatalog.test.js tests/openRouterRouting.test.js`

Expected: falhas por módulos ainda inexistentes.

- [ ] **Step 3: Implementar os módulos de configuração, catálogo e política**

Em `openRouterPrefs.js`, usar a chave `espaco-branco:openrouter-preferences-v1`, migrar o modelo legado uma única vez, preservar voz/formato TTS e devolver cópias defensivas. Preferência de cada função: `{ model, fallbacks, voice?, responseFormat? }`. Modelo padrão Chat/Canvas: `openrouter/auto`.

Em `openRouterCatalog.js`, buscar o catálogo completo e os catálogos dedicados em paralelo, autorizando somente quando houver chave. Manter cache em memória por sessão com `loadedAt`; nunca usar `localStorage`. Normalizar os descritores `architecture` e `supported_parameters`. `requirements` aceita `{ inputModalities = [], requireImageReferences = false, voice = "", responseFormat = "", requiredParameters = [] }`.

Em `openRouterRouting.js`, serializar preferências com slugs deduplicados e números positivos finitos. `runWithModelFallback` chama `request(modelId)` em ordem, ignora incompatíveis, propaga cancelamento e `401`, tenta o próximo em `400/402/403/404/408/409/413/422/429/5xx`, e devolve o último erro quando não resta modelo. O resultado de sucesso preserva o valor retornado por `request` e acrescenta metadados de tentativa sem exigir formato específico.

- [ ] **Step 4: Adicionar o comando de testes e verificar GREEN**

Em `package.json`, adicionar `"test": "node --test tests/*.test.js"`.

Run: `npm test`

Expected: todos os testes da Task 1 passam.

- [ ] **Step 5: Registrar verificação da etapa**

Registrar no ledger desta etapa que não há commit Git, por decisão do projeto, e que o comando `npm test` passou.

### Task 2: Chat, Canvas, server tool e modelo efetivamente utilizado

**Files:**
- Modify: `src/services/openrouter.js`
- Modify: `src/services/gemini.js:65-67,301-320,471-520,700-745`
- Create: `tests/openrouterText.test.js`

**Interfaces:**
- Consumes: preferências e roteamento da Task 1.
- Produces:
  - `toOpenRouterBody(payload, model, options = {}): object`
  - `openRouterGenerate(payload, model, signal, options = {}): Promise<Response>`
  - `fromOpenRouter(json): { model, candidates }` preservado.

- [ ] **Step 1: Escrever testes RED do payload e integração de Chat/Canvas**

Verificar:
- `models: [principal, ...fallbacks]` sem duplicatas;
- `provider` é incluído conforme a política;
- `google_search` gera `{ type: "openrouter:web_search", parameters: { engine: "exa", max_uses: 3, max_results: 5 } }` em `tools`;
- não há `plugins: [{ id: "web" }]` nem ferramenta `openrouter:web_search` duplicada;
- MCP continua como `type: "function"` no mesmo array;
- a resposta `json.model` é mantida no formato Gemini convertido;
- chamadas de texto usam preferência `chat` e Canvas estruturado usa `canvas`, não um único modelo global;
- sem chave OpenRouter o corpo Gemini e fallback Gemini não mudam.

- [ ] **Step 2: Executar testes e observar RED**

Run: `node --test tests/openrouterText.test.js`

Expected: falhas porque `options`, o server tool e as preferências por função ainda não existem.

- [ ] **Step 3: Implementar a integração de texto**

Em `openrouter.js`, aceitar `options.functionId`, `options.catalog` e `options.requirements`, construir o array de modelos e as preferências pela Task 1. Manter a assinatura antiga válida como `functionId: "chat"`. Converter a resposta sem perder ferramentas e citações.

Em `gemini.js`, substituir `getOpenRouterModel()` pelas preferências da função correspondente. Exibir `OpenRouter · modelo-configurado` antes e o `data.model` efetivamente utilizado após a resposta, sem confundir fallback com escolha. Em Canvas, selecionar apenas modelos com `structured_outputs` quando o catálogo estiver carregado; não enviar fallback incompatível.

- [ ] **Step 4: Executar testes e build**

Run: `npm test && npm run build`

Expected: testes verdes e build exitoso.

- [ ] **Step 5: Registrar verificação da etapa**

Registrar ausência de commit Git e os resultados dos comandos.

### Task 3: Geração e edição de imagens pelo OpenRouter

**Files:**
- Create: `src/services/openRouterMedia.js`
- Modify: `src/services/gemini.js:805-896`
- Create: `tests/openRouterImage.test.js`

**Interfaces:**
- Consumes: catálogo e `runWithModelFallback` da Task 1.
- Produces:
  - `openRouterGenerateImage({ prompt, references = [], signal, fetchImpl = fetch }): Promise<{ imageUrl, rawBase64, mimeType, caption, modelName, model }>`
  - `references`: `{ mimeType: string, data: string }[]`.

- [ ] **Step 1: Escrever testes RED de Imagem**

Verificar:
- POST para `/api/v1/images` com `model`, `prompt`, `response_format: "b64_json"`;
- referências usam `{ type: "image_url", image_url: { url: "data:<mime>;base64,<data>" } }`;
- modelo sem `input_references` é ignorado quando há edição;
- `429` no principal tenta o próximo modelo compatível;
- `401` e cancelamento não tentam o próximo;
- resposta `b64_json` produz o mesmo contrato atual de imagem;
- URL de resposta é baixada e convertida quando possível;
- erro de download de URL é explícito;
- sem chave OpenRouter continua usando Nano Banana.

- [ ] **Step 2: Executar testes e observar RED**

Run: `node --test tests/openRouterImage.test.js`

Expected: falha porque a rota `/images` ainda não existe.

- [ ] **Step 3: Implementar a API de imagem e integrar**

Em `openRouterMedia.js`, implementar a chamada autenticada, parsing de `data[0]` e fallback pelo runner da Task 1. Carregar o catálogo antes de enviar referências; quando não houver referências, todos os modelos de imagem podem participar. Informar o modelo usado no retorno.

Em `callNanoBananaImageAPI`, converter anexos/imagem anterior uma única vez e delegar ao OpenRouter quando houver chave. Manter a implementação Gemini inalterada no outro caminho. Não usar Chat Completions para modelos de imagem.

- [ ] **Step 4: Executar testes e build**

Run: `npm test && npm run build`

Expected: testes verdes e build exitoso.

- [ ] **Step 5: Registrar verificação da etapa**

Registrar ausência de commit Git e os resultados dos comandos.

### Task 4: TTS com modelos, vozes e formatos reais

**Files:**
- Modify: `src/services/openRouterMedia.js`
- Modify: `src/services/gemini.js:748-803`
- Create: `tests/openRouterSpeech.test.js`

**Interfaces:**
- Consumes: preferências de `speech`, catálogo e runner da Task 1.
- Produces:
  - `openRouterGenerateSpeech({ text, voiceName, signal, fetchImpl = fetch }): Promise<{ audioUrl, model, voice, responseFormat }>`
  - `openRouterGenerateImage(...)` permanece compatível com Task 3.

- [ ] **Step 1: Escrever testes RED de TTS**

Verificar:
- POST para `/api/v1/audio/speech` com `model`, `input`, `voice` e `response_format`;
- `output_delivery` não é enviado;
- voz/formato são validados no catálogo antes da chamada;
- fallback incompatível com a voz escolhida é ignorado;
- `audio/mpeg` vira Object URL sem conversão;
- `audio/pcm` é encapsulado em WAV, preservando taxa quando disponível;
- erro de `401` não tenta próximo modelo;
- sem chave OpenRouter o caminho Gemini TTS continua inalterado.

- [ ] **Step 2: Executar testes e observar RED**

Run: `node --test tests/openRouterSpeech.test.js`

Expected: falha porque a rota `/audio/speech` ainda não existe.

- [ ] **Step 3: Implementar TTS e integrar ao player**

Em `openRouterMedia.js`, escolher preferência de voz e formato persistida; preferir `mp3` se disponível, depois `pcm`, e `wav` somente se anunciado. Ler bytes e Content-Type, encapsular PCM cru com utilitário compartilhado e criar Object URL. Quando a taxa não for publicada, usar 24 kHz e registrar esse fallback no retorno, não como fato confirmado do provedor.

Em `callGeminiTTSAPI`, usar o OpenRouter quando houver chave, mantendo o retorno string atual para compatibilidade com o player. Se necessário para telemetria, retornar um objeto compatível com o chamador somente depois de adaptar todos os pontos de uso; não quebrar o player existente.

- [ ] **Step 4: Executar testes e build**

Run: `npm test && npm run build`

Expected: testes verdes e build exitoso.

- [ ] **Step 5: Registrar verificação da etapa**

Registrar ausência de commit Git e os resultados dos comandos.

### Task 5: Decisions multimodal e regras locais

**Files:**
- Create: `src/services/openRouterDecisions.js`
- Modify: `src/services/gemini.js:85-218`
- Create: `tests/openRouterDecisions.test.js`

**Interfaces:**
- Consumes: preferências `decisions`, catálogo e runner da Task 1.
- Produces:
  - `openRouterDecide({ questions, state, signal, fetchImpl = fetch }): Promise<DecisionsResponse | null>`
  - `toOpenRouterDecisionState(inputBlocks): string | Array`

- [ ] **Step 1: Escrever testes RED de Decisions**

Verificar:
- `choice`, `score` e `noul` são enviados sem alteração;
- blocos de imagem viram `image_url`; PDFs viram `file`; áudio e vídeo têm suas formas documentadas;
- texto vira `state` string quando não há mídia;
- modelos sem modalidade necessária são ignorados;
- sucesso devolve `answers` e `model` para o parsing atual;
- falha de todos os modelos devolve `null`, acionando regras locais;
- cancelamento propaga `AbortError`;
- sem chave OpenRouter o endpoint Gemini Decisions permanece inalterado.

- [ ] **Step 2: Executar testes e observar RED**

Run: `node --test tests/openRouterDecisions.test.js`

Expected: falha porque o adaptador Decisions não existe.

- [ ] **Step 3: Implementar Decisions e integrar**

Em `openRouterDecisions.js`, converter o `state`, aplicar política e retornar `null` após falhas recuperáveis; `401` deve propagar para revisão da chave, não ser mascarado como falta de decisão. Em `gemini.js`, montar as perguntas uma vez e escolher OpenRouter ou Gemini, preservando parsing, thresholds e badges atuais. Usar o modelo efetivamente usado no badge quando disponível.

- [ ] **Step 4: Executar testes e build**

Run: `npm test && npm run build`

Expected: testes verdes e build exitoso.

- [ ] **Step 5: Registrar verificação da etapa**

Registrar ausência de commit Git e os resultados dos comandos.

### Task 6: Interface com abas, pesquisa, fallbacks e preferências globais

**Files:**
- Create: `src/components/OpenRouterModelPicker.jsx`
- Create: `src/components/OpenRouterRoutingSettings.jsx`
- Modify: `src/components/ModelsRoutersPanel.jsx`
- Modify: `src/components/ApiKeyField.jsx`
- Create: `tests/openRouterUIContracts.test.js`

**Interfaces:**
- Consumes: todas as preferências e o catálogo da Task 1.
- Produces:
  - `<OpenRouterModelPicker functionId catalog requirements />`
  - `<OpenRouterRoutingSettings preferences onChange />`
  - `OpenRouterField({ onCredentialsChanged }): JSX.Element`
  - `ModelsRoutersPanel()` com abas `chat`, `canvas`, `image`, `speech`, `decisions`.

- [ ] **Step 1: Escrever testes RED dos contratos da interface**

Usar testes de comportamento com ReactDOM e `act` quando praticável, ou testes de contrato de funções puras extraídas do componente. Verificar:
- cinco abas na ordem definida;
- busca encontra nome, ID e descrição sem diferenciar maiúsculas;
- modelos selecionados ausentes são sinalizados como indisponíveis;
- adicionar fallback respeita unicidade e máximo 3;
- subir/descer altera a ordem persistida;
- salvar credencial dispara atualização do catálogo;
- mudar ordenação para `order` não produz `sort`;
- não há opções de embedding/reranking/vídeo nas abas.

- [ ] **Step 2: Executar testes e observar RED**

Run: `node --test tests/openRouterUIContracts.test.js`

Expected: falhas porque os componentes/contratos não existem.

- [ ] **Step 3: Implementar os componentes**

Em `OpenRouterModelPicker`, exibir campo de busca, lista filtrada com janelamento simples se necessário, badges de capacidades, contexto e preço, principal e fallbacks reordenáveis. Manter seleção atual mesmo quando indisponível, sem apagá-la silenciosamente.

Em `OpenRouterRoutingSettings`, implementar controles globais, explicações de custo/privacidade, campos de `max_price` apenas para texto, partição apenas quando houver múltiplos modelos, e botão “Restaurar roteamento automático”.

Em `ModelsRoutersPanel`, manter as seções Gemini existentes e acrescentar uma área OpenRouter com as cinco abas. Remover o campo único de modelo da `OpenRouterField`, mantendo chave, explicações e salvamento; `onCredentialsChanged` recarrega o catálogo. Em Imagem e Voz, mostrar controles compatíveis com o catálogo carregado.

- [ ] **Step 4: Executar testes, build e inspeção no navegador**

Run: `npm test && npm run build`

Expected: todos os testes e build passam.

Em `http://127.0.0.1:5173`, abrir Modelos e roteadores e verificar as cinco abas, pesquisa, fallback, preferências globais, atualização do catálogo e ausência de erros novos no console.

- [ ] **Step 5: Registrar verificação da etapa**

Registrar ausência de commit Git e os resultados dos comandos e inspeção.

### Task 7: Verificação integrada e documentação

**Files:**
- Modify: `README.md`
- Create: `tests/openRouterIntegration.test.js`
- Modify: `docs/superpowers/plans/2026-12-15-openrouter-multimodal-progress.md`

**Interfaces:**
- Consumes: todas as interfaces anteriores.
- Produces: fluxo completo de configuração e execução, sem chave real em testes.

- [ ] **Step 1: Escrever testes RED dos fluxos integrados**

Mockar HTTP e validar os cinco fluxos: chat com fallback server-side; Canvas com JSON; imagem com referência; TTS com voz/formato; Decisions com mídia. Incluir casos do Review Focus: modelo removido, `401`, cancelamento e ausência de chave.

- [ ] **Step 2: Executar testes e observar RED se algum contrato não estiver conectado**

Run: `node --test tests/openRouterIntegration.test.js`

Expected: falhas apenas em integrações ainda incompletas; se todos já estiverem conectados, registrar que os testes foram adicionados como cobertura de contrato antes de qualquer correção e executar os testes existentes para provar regressão.

- [ ] **Step 3: Completar integrações e documentar**

Atualizar README com os endpoints, funções, privacidade, fallback, limites de custo e configuração. Não alterar contratos documentados sem atualizar seus testes.

- [ ] **Step 4: Verificação final completa**

Run: `npm test && npm run build`

Expected: todos os testes e build passam, sem avisos novos. Inspecionar o app e confirmar ausência de regressões nos caminhos Gemini.

- [ ] **Step 5: Registrar resultado e revisão final**

Registrar todos os resultados, decisões e limitações. Como não há Git, não inicializar repositório nem criar commit; o histórico do plano é o registro desta implementação.
