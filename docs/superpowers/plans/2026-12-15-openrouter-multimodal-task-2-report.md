# Task 2 — relatório de implementação

## Escopo e baseline

- Base: `a01dabeece49e61d3c3ef4c1b5da28a9c6a3dd1c`.
- Commit pedido: `feat: integrate OpenRouter chat and canvas routing`.
- Nenhum push, alteração de ledger, componente ou trabalho de outra task foi incluído.
- O serviço funcional de `4055d9e` foi restaurado como ponto de partida. O `decisionsClient` sem consumers e o import inexistente de `openrouterError` não foram mantidos.
- Os exports históricos de texto, imagem, voz e Decisions foram preservados. Em `constants.js`, os exports `STORAGE_KEYS`, `SPRING`, `PROMPTS`, `GEMINI_CONTENT_RULES`, `CHAT_MODELS`, `NANO_BANANA_MODELS`, `DICTATION` e `CANVAS_QUICK_ACTIONS` foram restaurados; as entradas atuais `summarize`, `translate`, `checklist` e `column-fill` e suas instruções foram mantidas.

## TDD — RED observado

Comando focado:

```sh
node --test src/services/openrouterText.test.js
```

Houve duas verificações preliminares de arnês/baseline que não foram contadas como RED comportamental:

1. A restauração histórica ainda tinha imports ESM sem extensão, causando `ERR_MODULE_NOT_FOUND` em `../config/apiKey`; os imports dos arquivos desta task foram tornados explícitos.
2. Os doubles de navegador precisaram de uma chave Gemini fake e de `FileReader`; isso foi corrigido no teste, sem chave real e sem alterar o comportamento de produção.

O RED válido seguinte executou 18 testes: **8 passaram e 10 falharam por comportamento ausente**. As falhas observadas foram:

- parâmetros Exa `max_uses: 3` e `max_results: 5` ausentes;
- ausência de consulta ao catálogo e de aviso quando ele falha;
- ausência dos filtros de imagem, PDF e áudio;
- envio mesmo sem modelo compatível;
- label ainda preso ao modelo configurado em vez de `data.model`;
- Canvas sem validação de `structured_outputs` e de modelo salvo ausente;
- Chat com anexo/MCP ainda enviando o principal incompatível.

Nesse mesmo RED, os testes de preservação de Gemini sem chave OpenRouter, exports, `fromOpenRouter`, 401 e cancelamento já passaram.

## Implementação mínima

- `toOpenRouterBody` continua usando `buildModelFields` e `buildProvider`: principal primeiro, fallbacks únicos (máximo três), somente `model` sem fallbacks, precedência de `order` sobre `sort`, e campos de Chat Completions preservados.
- `google_search` gera uma única entrada, no mesmo array das funções MCP:

  ```js
  { type: "openrouter:web_search", parameters: { engine: "exa", max_uses: 3, max_results: 5 } }
  ```

  Não é criado `plugins: [{ id: "web" }]`, e a server tool não é duplicada.
- O catálogo `chat` é buscado apenas quando há requisitos especiais (anexos multimodais, MCP ou saída estruturada), usando `fetchCatalog("chat", { apiKey, signal })` e o cache da Task 1. Um catálogo já fornecido em `options.catalog` é aceito para composição/teste.
- A compatibilidade usa os campos normalizados `inputModalities`, `outputModalities` e `supportedParameters`. Exige saída `text`; imagem exige `image`; PDF aceita `document`, `file` ou `pdf`; áudio exige `audio`; MCP exige `tools`; Canvas estruturado exige `structured_outputs`.
- Principal e fallbacks incompatíveis são removidos antes do POST. Se nenhum candidato serve, o erro ocorre antes do POST. Para Canvas, modelo salvo ausente de um catálogo carregado também gera erro explícito antes do POST.
- Se o catálogo falha para requisitos especiais, somente o principal é usado, os fallbacks não verificados são descartados daquela requisição e um aviso de compatibilidade não confirmada é emitido por `onAgentStep`. Nenhuma preferência salva é regravada ou apagada.
- `runWithModelFallback` controla as tentativas do cliente. O primeiro POST contém os candidatos compatíveis em `models`; uma nova tentativa usa o candidato atual sem reenviar a lista. `AbortError` e 401 interrompem imediatamente; o `Response` de erro HTTP permanece disponível ao consumer sem consumir seu corpo.
- Chat continua lendo `getFunctionPrefs("chat")`; Canvas estruturado continua lendo `getFunctionPrefs("canvas")`; ambos usam `getOpenRouterPrefs().routing`.
- `fromOpenRouter` mantém `json.model`, function calls, mensagem OpenRouter para o loop MCP, raciocínio e citações convertidas ao contrato Gemini.
- A telemetria inicial informa `OpenRouter · modelo-configurado`. Depois da resposta, `data.model` substitui o label e emite uma etapa de modelo utilizado. O fallback efetivo não é apresentado como preferência salva nem como `reserva` do Gemini.
- Sem chave OpenRouter, os caminhos Gemini de Chat e Canvas não passam pelo novo código de catálogo/roteamento.

## Arquivos da task

- `src/services/openrouter.js` — restauração do serviço, server tool, filtros, fallback e contratos de texto/imagem/voz/Decisions.
- `src/services/gemini.js` — integração de telemetria/callback e modelo efetivo; imports ESM explícitos.
- `src/config/constants.js` — somente reparo dos exports/contratos, preservando as quick actions atuais.
- `src/services/openrouterText.test.js` — 18 testes `node:test`, com storage e fetch mockados.
- `docs/superpowers/plans/2026-12-15-openrouter-multimodal-task-2-report.md` — este relatório.

## GREEN e verificação

| Comando | Resultado observado |
| --- | --- |
| `node --test src/services/openrouterText.test.js` | **18/18 passaram**, 0 falhas, 0 cancelados/skipped. |
| `npm test` | **111/111 passaram**, 0 falhas, 0 cancelados/skipped. |
| `npm run build` | **Sucesso**, 2430 módulos transformados, build Vite concluído em 20,33 s. |

O build emitiu somente o aviso não bloqueante já conhecido do Vite sobre chunks maiores que 500 kB; não houve erro de compilação.

## Self-review do diff da task

Revisão do diff entre `a01dabe` e o commit desta task, sem subagente, conforme solicitado:

- Quick actions atuais preservadas, inclusive instruções e IDs `summarize`, `translate`, `checklist` e `column-fill`.
- Gemini sem chave OpenRouter coberto por testes de URLs, corpos, schema e fallback tanto no Chat quanto no Canvas.
- Filtros cobrem principal e fallbacks, inclusive o caso de principal incompatível e o caso sem nenhum candidato compatível.
- `openRouterImage`, `pcmToWav`, `openRouterSpeech` e `openRouterDecisions` permanecem com a implementação restaurada de `4055d9e`; a comparação desse arquivo contra `4055d9e` mostra mudanças apenas nos imports e no caminho de Chat/Canvas.
- Não há `decisionsClient`, import de `./openrouterError`, plugin `web`, backend, SDK ou dependência nova.
- `git diff --check` não apontou erros de whitespace.
- Ledger e briefs criados por outros trabalhos permanecem fora do stage/commit.

## Rodada de correções 1 — revisão independente

A revisão do commit `1a28cd5` encontrou três questões importantes, todas corrigidas nesta rodada:

1. a compatibilidade consultava o catálogo `chat` (`output_modalities=text`), em vez do catálogo completo exigido para requisitos multimodais/estruturados;
2. a indisponibilidade do catálogo no Canvas podia ficar silenciosa;
3. erros do OpenRouter codificados em HTTP 200 eram convertidos em resposta de sucesso e não acionavam o fallback do cliente.

### RED observado na rodada

Os testes de regressão foram adicionados antes das alterações de produção:

- a expectativa do catálogo completo (`/models?output_modalities=all`) falhou porque a implementação ainda consultava `/models?output_modalities=text`;
- o contrato do Canvas falhou porque não expunha `compatibilityWarning` quando o catálogo não estava disponível;
- os casos de erro codificado `400`, `429` e `503` em HTTP 200 falharam porque havia apenas uma chamada e o serviço devolvia um erro como resposta em vez de tentar o candidato seguinte;
- o erro final e o `401` codificado também falharam porque não carregavam status nem preservavam o corpo real do erro.

### GREEN e verificação da rodada

| Comando | Resultado observado |
| --- | --- |
| `node --test src/services/openrouterText.test.js` | **24/24 passaram**, 0 falhas, 0 cancelados/skipped. |
| `npm test` | **117/117 passaram**, 0 falhas, 0 cancelados/skipped. |
| `npm run build` | **Sucesso**, 2430 módulos transformados, build Vite concluído em 16,54 s. |

O build emitiu somente o aviso não bloqueante já conhecido do Vite sobre chunks maiores que 500 kB; não houve erro de compilação.

### Implementação da rodada

- A resolução de compatibilidade agora busca `fetchCatalog("all", { apiKey, signal })`, preservando o cache por tipo.
- O Canvas captura o aviso de compatibilidade não confirmada e o expõe no retorno como `compatibilityWarning`; o aviso também acompanha erros HTTP.
- Erros OpenRouter codificados em HTTP 200 viram exceções com `status` e `response`. O runner existente decide a política: `400/429/503` avançam para o fallback, `401` interrompe, e o último erro real é devolvido ao consumer.
- Nenhum caminho Gemini sem chave OpenRouter foi alterado.

### Arquivos alterados na rodada

- `src/services/openrouter.js`
- `src/services/gemini.js`
- `src/services/openrouterText.test.js`

O ledger e os artefatos de planejamento não fazem parte do commit desta correção.

## Preocupações

- Nenhuma preocupação funcional pendente nos requisitos desta task.
- O aviso de tamanho de chunks do Vite permanece; ele não foi introduzido nem tratado aqui porque está fora do escopo e não impede o build.
