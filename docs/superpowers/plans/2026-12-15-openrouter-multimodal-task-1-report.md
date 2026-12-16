# Task 1 — Preferências, catálogo e política de roteamento — Relatório

**Task:** `2026-12-15-openrouter-multimodal-task-1-brief.md`
**Executor:** subagente (esta sessão) · **Sem Git** (diretório não é repositório; nada foi commitado/inicializado)
**Status final:** DONE_WITH_CONCERNS (ver "Trabalho concorrente" e "Decisões e premissas")

## Verificação final

| Etapa | Resultado |
|---|---|
| `npm test` (após `test` script → `node --test "src/**/*.test.js"`) | **71 testes, 71 pass, 0 fail** |
| Por arquivo | canvasSpreadsheet 18 · openrouterRouting 19 · openrouterCatalog 22 · openrouterPrefs 12 |
| `npm run build` | **OK** (`✓ built in ~35–40s`; só avisos pré-existentes de chunk > 500 kB) |
| Testes focado (pré-implementação, RED) | 15 falhas por comportamento ausente, não por sintaxe |
| Testes focados (pós-implementação, GREEN) | 53/53 nos três arquivos da task |

Baseline (sem minhas mudanças, 20 testes passando): canvasSpreadsheet + routing legado. Nenhum teste existente foi removido ou afrouxado; os 6 testes legados de routing continuam intactos e passando.

## Ciclo TDD

### Step 1 — testes escritos antes da implementação
- `src/config/openrouterPrefs.test.js` (novo, 12 testes): migração legada `openrouter/auto` → Chat/Canvas; modelo legado salvo; escolha explícita não é sobrescrita; JSON malformado → preferências seguras; JSON válido com forma inesperada (`42`, `"texto"`, `[1,2,3]`, `null`) → seguras; sanitização de fallbacks lidos do storage (strings, únicos, sem principal, máx. 3); `setFunctionPrefs` limita a 3 únicos sem repetir principal; fallbacks independentes por função; extras de fala (`voice`/`responseFormat`) preservados; `setRouting` normaliza e `order` suprime `sort`; `resetRouting` restaura `DEFAULT_ROUTING` sem apagar modelos; `OPENROUTER_FUNCTIONS`/`DEFAULT_FUNCTION_PREFS` expostos. Usa `localStorage` em memória (`globalThis.window`), nada de navegador real.
- `src/services/openrouterCatalog.test.js` (criado por mim; depois **mesclado** com trabalho concorrente — ver seção abaixo): endpoints (`output_modalities=all`, `/images/models`, `/audio/speech/models`, `?output_modalities=text`), cache em memória com reuso e `force` recarregando, `loadedAt` visível no array retornado, erro em `!res.ok` com status, `Authorization: Bearer` só quando `apiKey` fornecida (nunca na URL; ausente sem chave), `fetchAllCatalogs` (paralelo all+image+speech), normalização de modalidades string/objeto, `supported_parameters` tipados → strings, descritor `speech` (`voice.values`, `response_format.values`), tolerância a entrada `null`, `supportsVoice`/`supportsResponseFormat`, `isChatCompatible`/`supportsStructured`/`supportsImageEdit`, `searchModels`. `fetch` é mockado; nenhum teste toca a rede.
- `src/services/openrouterRouting.test.js` (estendido, 6 testes originais preservados): `buildModelFields` limita a 3; `data_collection`/`zdr`/`allow_fallbacks` serializados; `order` suprime `sort` mesmo com `partition: "none"`; `runWithModelFallback` — resultado exato do request, skip de incompatíveis (não entram em `attempts`), 401 e AbortError propagam sem tentar o próximo, 429 tenta o próximo, `400/402/403/404/408/409/413/422/429` e 5xx retentáveis, 418 para a cadeia, último erro lançado quando nada funciona, sem `isCompatible` tenta todos, sem candidato utilizável lança erro próprio (`NO_COMPATIBLE_MODEL`).

### Step 2 — RED observado
`node --test src/config/openrouterPrefs.test.js src/services/openrouterCatalog.test.js src/services/openrouterRouting.test.js`

Resultado: **35 testes, 20 pass, 15 fail** — todas as falhas por comportamento ausente (exports inexistentes `runWithModelFallback`/`supportsVoice`/`supportsResponseFormat`/`fetchAllCatalogs`, `loadedAt` ausente, fallbacks sem teto de 3, `supported_parameters` tipados não normalizados, `Authorization` ausente, etc.). Nenhuma falha por erro de sintaxe. (Detalhe: a falha de import em `openrouterRouting.test.js` derruba o arquivo inteiro no RED; após a implementação os 6 testes legados + 13 novos passam.) Uma falha inicial era erro do meu teste (`"imagem"` vs `"imagens"`), corrigida antes de implementar.

### Step 3 — implementação mínima
- `openrouterRouting.js`: +`MAX_FALLBACKS = 3` (aplicado em `buildModelFields`), `isRetryableStatus()`, `runWithModelFallback({ modelIds, request, isCompatible, signal })`. `buildProvider` inalterado (`order` já suprimia `sort`; `require_parameters`/`max_price` já só iam para Chat/Canvas).
- `openrouterPrefs.js`: leitura tolerante (`asPlainObject`/`asString`), fallbacks saneados na leitura e na escrita (únicos, sem principal, máx. 3), JSON malformado/forma inesperada → preferências seguras, `order` suprime `sort` também na leitura, `import` com extensão `.js` (node ESM). APIs e exports existentes preservados.
- `openrouterCatalog.js`: `fetchCatalog` aceita `{ signal, force, apiKey }` (chave só no header `Authorization: Bearer`, nunca na URL/cache/log); cache em memória com `loadedAt` (ISO) anexado ao array devolvido; `fetchAllCatalogs` (all+image+speech em paralelo); normalização de modalidades string/objeto, `supported_parameters` tipados (`{type|name|id}`), descritor `speech` → `{ voiceValues, responseFormatValues }`; novos helpers `supportsVoice`/`supportsResponseFormat` (sem restrição declarada ⇒ aceita qualquer valor). **Preservado intacto**: `formatModelPrice` (trabalho concorrente, ver abaixo), `searchModels`, `isChatCompatible`, `supportsStructured`, `supportsImageEdit`, assinatura de `fetchCatalog(kind, { signal, force })`, endpoints (incl. `decisions` legado).
- `package.json`: `"test"` → `node --test "src/**/*.test.js"` (cobre `src/lib`, `src/services`, `src/config`; verificado no Windows/PowerShell; exit 0).

### Step 4 — suíte completa e build
`npm test` → 71/71 pass. `npm run build` → sucesso. Wrap: 6 testes legados de routing + 12/14 testes canvas pré-existentes seguem válidos.

### Step 5 — self-review vs. baseline (`docs/superpowers/plans/baselines/2026-12-15-openrouter-task-1/`)
Diff conferido arquivo a arquivo (`git --no-index`):
- `openrouterRouting.js`: só adições (`MAX_FALLBACKS`, `isRetryableStatus`, `runWithModelFallback`, slice em `buildModelFields`). Sem remoções.
- `openrouterPrefs.js`: refactor interno de leitura/escrita; exports e formato persistido inalterados; comportamento legado mantido (verificado por testes legados + novos).
- `openrouterCatalog.js`: adições + normalização mais tolerante; `fetchCatalog` continua compatível (novo `apiKey` é opcional); `speech` mudou de "descritor bruto" para `{ voiceValues, responseFormatValues }` — **breaking change interno**, porém nenhum consumidor no repositório usava `.speech` (verificado por grep) e o brief exige tratar `voice.values`/`response_format.values`.
- `openrouterRouting.test.js`: apenas +1 linha de import e testes novos anexados.
- `package.json`: apenas a linha `test`.
- Novos: `openrouterPrefs.test.js`, `openrouterCatalog.test.js`.
- `src/lib/canvasSpreadsheet.test.js`, `openrouter.js`, `gemini.js`, UI: **intocados**.

## Trabalho concorrente (importante)
Durante a execução, **outro processo editou este workspace** (não fui eu e não fui avisado):
- Criou `src/services/openrouterCatalog.test.js` (4 testes de `formatModelPrice`) e adicionou `formatModelPrice` a `openrouterCatalog.js` — **sobrescreveu meu `openrouterCatalog.test.js`** minutos após eu criá-lo. Detectei porque o arquivo mudou de conteúdo/timestamp entre dois comandos meus.
- Chegou a flipar `package.json` (incluindo `openrouterCatalog.test.js` no `test` script) e depois reverteu para o original.
- `openrouterPrefs.js` teve mtime alterado sem mudança de conteúdo.

Ação tomada: **preservei todo o trabalho alheio** — `formatModelPrice` mantido intacto em `openrouterCatalog.js` e os 4 testes de preço mantidos no topo de `openrouterCatalog.test.js`, com meus 18 testes anexados abaixo. Meu `test` script com glob supera a adição manual temporária (`src/**/*.test.js` inclui o arquivo da outra sessão). Nenhum arquivo de terceiros foi revertido. Risco residual: se a sessão concorrente ainda estiver ativa, os dois podem colidir novamente em `package.json`/`openrouterCatalog.*` — ver Preocupações.

## Decisões e premissas
1. **`apiKey` só via opção** `{ apiKey }` de `fetchCatalog`/`fetchAllCatalogs` — não leio `localStorage` dentro do catálogo (o módulo segue puro/testável em node). Quem chama decide passar `getOpenRouterApiKey()`. Chave nunca entra em URL, body ou cache.
2. **Erros sem `status`** (ex.: falha de rede do `fetch`) tratam-se como **não retentáveis** — leitura literal de "Retry ... otherwise stop". Erros com `status` em {400,402,403,404,408,409,413,422,429} ou 5xx tentam o próximo candidato; demais, encerram a cadeia. 401/AbortError nunca tentam o próximo.
3. **AbortError pré-existente** (`signal.aborted` antes de chamar `request`): lança `AbortError` sem chamar `request` nem contar tentativa.
4. **`attempts`** = candidatos efetivamente chamados (incompatíveis excluídos), incluindo o que eventualmente sucedeu.
5. **`loadedAt`** é anexado como propriedade do array retornado pelo cache (ISO string); cache continua só em memória, nada vai para `localStorage` (há teste garantindo isso).
6. **`supported_parameters`/`output_modalities`**: descritores objeto aceitam `type` (modalidades) e `type|name|id` (parâmetros); objetos sem chave reconhecida são descartados. Valores são deduplicados.
7. **`order` suprime `sort` também na leitura** de preferências salvas (antes só valia na escrita/serialização).
8. `speech` normalizado para `{ voiceValues, responseFormatValues }`; sem descritor ⇒ `null` (como antes).
9. Sem candidato compatível: lança `Error` com `code: "NO_COMPATIBLE_MODEL"`.

## Arquivos alterados/criados
| Arquivo | Ação |
|---|---|
| `src/config/openrouterPrefs.js` | mod (imports `.js`, leitura endurecida, teto 3, html) |
| `src/config/openrouterPrefs.test.js` | **novo** |
| `src/services/openrouterCatalog.js` | mod (normalização, cache+loadedAt, auth opcional, `fetchAllCatalogs`, helpers de voz/formato; `formatModelPrice` do terceiro preservado) |
| `src/services/openrouterCatalog.test.js` | **novo** + mesclado com testes pré-existentes do terceiro |
| `src/services/openrouterRouting.js` | mod (+`MAX_FALLBACKS`, +`runWithModelFallback`, +`isRetryableStatus`) |
| `src/services/openrouterRouting.test.js` | mod (import + 13 testes novos; 6 legados intactos) |
| `package.json` | mod (`test` → glob `src/**/*.test.js`) |

## Preocupações
- **Sessão concorrente ativa** no mesmo diretório: edições mútuas já ocorreram (sobrescrita do meu teste, flip de `package.json`). Se a outra sessão ainda estiver rodando, pode sobrescrever minha versão de `package.json` (perdendo o glob do `npm test`) ou de `openrouterCatalog.*`. Recomendo o orquestrador serializar o trabalho ou isolar em worktrees, e revalidar `npm test` ao final.
- **`fetchAllCatalogs` e `supportsVoice`/`supportsResponseFormat` são APIs novas sem consumidor na UI ainda** — a Task de UI/integração (gemini.js/painel) precisará ligá-las; até lá são código novo coberto só por testes unitários.
- **Erros de rede sem `status`** param a cadeia (premissa nº 2). Se o desejado for tratar como retentável, mudar `isRetryableStatus` e os testes correspondentes é trivial.
- **`speech` mudou de forma** (descritor bruto → `{ voiceValues, responseFormatValues }`): seguro hoje (zero consumidores), mas documentado para quem for integrar a Task de voz.
- `npm run build` exibe avisos de chunk > 500 kB (pré-existentes) e um aviso de encoding do PowerShell no pipeline; nada disso bloqueia.
- Sem Git neste diretório: não há commit; o diff de referência é contra `docs/superpowers/plans/baselines/2026-12-15-openrouter-task-1/`.

## Adendo do orquestrador — revisão e Git

- A solicitação posterior do usuário autorizou Git e commits em `https://github.com/samuelyossef/openconvas.git`; a restrição acima ficou superada.
- Revisão independente: spec compliant e qualidade **Approved**, sem achados Critical.
- `src/config/openrouterPrefs.test.js` já constava no commit-base `5ba826c` e estava inalterado no diff final; o revisor o leu e executou separadamente (12/12). O pacote foi regenerado com essa ressalva explícita.
- Ruling: erros de transporte sem `status` continuam não retentáveis porque o brief exige retry apenas nos status enumerados e "otherwise stop". Mudar isso exigiria alterar o contrato aprovado e seus testes.
- Os call sites atuais foram verificados: Chat/Canvas usam `buildProvider(..., { chat: true })`; Imagem, Voz e Decisions passam pelo adaptador com `chat: false`. Manter essa separação é critério de aceite das integrações seguintes.
- Verificação do controlador após concorrência: 53/53 testes focados e `npm run build` exitoso. Uma falha transitória da suíte global veio de `canvasVersions.test.js`, trabalho não relacionado que estava sendo editado por outro processo; nenhum arquivo desse trabalho entra no commit da Task 1.
