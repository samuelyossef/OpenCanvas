# Integração OpenRouter multimodal e roteamento — Design

**Data:** 2026-12-15  
**Status:** aguardando aprovação

## Intenção

Transformar o OpenRouter de um único campo de modelo de texto em uma configuração multimodal completa. A pessoa usuária deve escolher modelos atualizados pelo catálogo oficial para cada função do espaço.branco, com fallbacks e política de provedores explícita.

## Decisões tomadas

- **Organização visual:** abas por função — Chat, Canvas, Imagem, Voz e Decisions — com preferências de roteamento compartilhadas.
- **Catálogo:** modelos buscados dinamicamente nas APIs oficiais, não uma lista fixa no código.
- **Compatibilidade:** cada função só apresenta e só envia solicitações a modelos com a modalidade e a rota necessárias.
- **Persistência:** preferências no `localStorage`; as chaves continuam mascaradas e nunca entram no código ou no build.
- **Execução:** frontend React/Vite existente, usando `fetch`, sem SDK ou backend novo.

## Objetivos

1. Manter a chave Gemini e a chave OpenRouter na seção Modelos e roteadores.
2. Exibir cinco abas: **Chat**, **Canvas**, **Imagem**, **Voz** e **Decisions**.
3. Em cada aba, permitir pesquisar por nome, ID ou descrição; selecionar o modelo principal; e adicionar, remover e reordenar fallbacks.
4. Mostrar capacidades, contexto e preços quando disponíveis no catálogo.
5. Oferecer preferências globais de provedor: automático, preço, throughput ou latência; `order`, `only`, `ignore`, `allow_fallbacks`, `require_parameters`, `data_collection` e `zdr`.
6. Em Chat Completions, oferecer `provider.max_price` por prompt, completion, imagem e requisição e a opção `sort.partition: none` quando houver múltiplos modelos.
7. Usar as rotas nativas corretas para cada função, inclusive edição com imagens de referência e escolha de voz no TTS.
8. Migrar a preferência antiga `openrouter/auto` para o modelo principal de Chat e Canvas sem exigir nova configuração.
9. Manter o comportamento atual quando não houver chave OpenRouter.

## Não objetivos

- Não implementar geração de vídeo, transcrição, embeddings, reranking ou clonagem de voz.
- Não adicionar backend, banco de dados ou contas de usuário.
- Não substituir o seletor Gemini atual por uma configuração universal fora das abas OpenRouter.
- Não implementar Batch API, jobs assíncronos ou streaming parcial de imagens nesta etapa.
- Não apresentar `:nitro`, `:floor` e `:exacto` como entradas independentes do catálogo; `:nitro`/`:floor` podem ser usados como atalhos de ordenação, com sua cobrança adicional explicada.

## Anti-objetivos

- Não enviar uma imagem, PDF, áudio ou referência a um modelo que não anuncia essa modalidade.
- Não tratar um modelo de imagem ou TTS como um modelo de chat.
- Não ativar automaticamente um fallback pago quando a pessoa selecionou apenas modelos gratuitos sem exibir esse comportamento.
- Não ocultar falhas de autenticação, crédito, privacidade ou incompatibilidade como se fossem sucesso.
- Não tentar todas as rotas indiscriminadamente para descobrir a capacidade de um modelo.

## Arquitetura funcional

### Funções e catálogos

| Aba | Saída/rota | Descoberta | Filtros mínimos |
| - | - | - | - |
| Chat | texto em `POST /api/v1/chat/completions` | `GET /api/v1/models?output_modalities=text` | modelos com texto na saída |
| Canvas | texto/JSON estruturado em `POST /api/v1/chat/completions` | mesmo catálogo | `structured_outputs` para modelos recomendados |
| Imagem | imagem em `POST /api/v1/images` | `GET /api/v1/images/models` | edição exige `input_references` quando houver referência |
| Voz | áudio em `POST /api/v1/audio/speech` | `GET /api/v1/audio/speech/models` | voz e formato escolhidos devem ser suportados |
| Decisions | respostas tipadas em `POST /api/v1/decisions` | `GET /api/v1/models?output_modalities=decisions` | modalidade de entrada compatível com o pedido |

Além disso, carregar `GET /api/v1/models?output_modalities=all` para cumprir a descoberta do catálogo completo. As abas usam os catálogos dedicados acima porque eles descrevem corretamente suas rotas e parâmetros. O seletor exibe apenas modelos válidos para a função; o catálogo completo não deve permitir selecionar embeddings, vídeo ou reranking para uma função incompatível.

Para Chat, marcar modelos compatíveis com `tools` e `structured_outputs`. Não ocultar modelos sem essas capacidades para chat simples, mas avisar quando ferramentas MCP ou saída estruturada não forem suportadas. Ao executar Canvas ou MCP, permitir escolher apenas modelos compatíveis com a necessidade atual.

Para imagens, usar `supported_parameters.input_references` e `input_modalities` para distinguir geração de edição. Uma edição não pode recair silenciosamente para um modelo que aceite apenas texto. A interface deve informar isso e permitir selecionar um modelo de edição.

Para TTS, obter as vozes e formatos dos descritores `output_modalities[type=speech].supported_parameters`. Oferecer `mp3`, `pcm` ou `wav` apenas quando anunciados; preferir `mp3` quando disponível. PCM deve ser encapsulado em WAV para reprodução, usando a taxa do modelo quando disponível. Se a voz for desconhecida, permitir entrada manual com aviso; omitir `voice` apenas quando o modelo suportar voz padrão.

### Preferências de modelos

Persistir por função:

```js
{
  chat: { model: "openai/gpt-5.2", fallbacks: ["anthropic/claude-sonnet-4.5"] },
  canvas: { model: "anthropic/claude-sonnet-4.5", fallbacks: [] },
  image: { model: "google/gemini-2.5-flash-image", fallbacks: [], voice: null },
  speech: { model: "hexgrad/kokoro-82m", fallbacks: [], voice: "pf_dora", responseFormat: "mp3" },
  decisions: { model: "google/gemini-decision-1", fallbacks: [] }
}
```

O exemplo mostra o formato, não uma lista obrigatória de modelos. O modelo padrão antigo continua `openrouter/auto`; a primeira execução bem-sucedida do catálogo pode sugerir modelos, mas nunca substituir silenciosamente escolhas salvas. Se o modelo selecionado deixar de existir, mantê-lo visível como “indisponível no catálogo” e exigir uma escolha antes da próxima chamada.

### Roteamento global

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

- `order` e `sort` não devem ser enviados juntos; `order` tem precedência no OpenRouter e a interface explica isso.
- `only` e `ignore` são listas de slugs separadas por vírgulas, normalizadas e deduplicadas.
- `require_parameters` e `max_price` são específicos de Chat Completions neste escopo e não são enviados para Imagem, Voz ou Decisions.
- `partition: none` aplica-se apenas ao array `models` em Chat/Canvas; o padrão `model` mantém a prioridade do modelo principal.
- `allow_fallbacks` controla fallback entre **provedores**, não remove os modelos de fallback configurados.
- O painel explica que um fallback de modelo pode alterar o custo e que o modelo efetivamente usado vem na resposta.
- Oferecer botão “Restaurar roteamento automático”, sem apagar modelos ou chaves.

## Execução por função

### Chat e Canvas

`POST /api/v1/chat/completions` envia `model: principal` e, quando houver fallbacks, `models: [principal, ...fallbacks]` com IDs únicos. O array inclui o principal porque é o formato documentado para Chat Completions. Exibir na telemetria o `json.model` efetivamente utilizado.

Preservar a adaptação Gemini ↔ OpenAI já existente para mensagens, ferramentas, JSON Schema e citações. Migrar a busca atual `plugins: [{ id: "web" }]` para `tools: [{ type: "openrouter:web_search", parameters: { engine: "exa" } }]`, que é o caminho recomendado pela documentação atual. Manter um limite explícito de chamadas de busca e exibir que o serviço tem custo separado. Se o endpoint de Chat rejeitar essa ferramenta, mostrar o erro real; não reverter silenciosamente ao plugin obsoleto.

Antes de enviar arquivos, validar o modelo selecionado e todos os fallbacks contra as modalidades necessárias. Se não houver catálogo disponível, preservar apenas o modelo escolhido manualmente e informar que a compatibilidade não pôde ser confirmada; nunca acrescentar fallbacks incompatíveis.

### Imagem

`POST /api/v1/images` recebe `model`, `prompt`, `response_format: "b64_json"` e `input_references` quando houver imagem anterior ou anexos. Solicitar base64 evita links temporários no histórico local. Ler `data[0].b64_json`, `data[0].url` e `media_type`; se houver URL, convertê-la para dados locais quando possível e informar quando não for.

Fallbacks são tentados em ordem no cliente, pois a rota de Imagens aceita um `model`, não o array `models` de Chat. Tentar o próximo modelo somente em erros de roteamento, indisponibilidade, limite, moderação ou capacidade (`400`, `402`, `403`, `404`, `408`, `409`, `413`, `422`, `429`, `5xx`). Nunca repetir após cancelamento. Exibir qual modelo produziu a imagem.

Antes de cada tentativa, excluir modelos sem suporte a referências quando o pedido for edição. A capacidade de cada modelo deve ser verificada antes de qualquer upload adicional; o mesmo payload já carregado na memória pode ser reutilizado, sem nova conversão.

### Voz

`POST /api/v1/audio/speech` recebe `model`, `input`, `voice` quando aplicável e `response_format`. Preferir bytes de áudio; não usar `output_delivery: "url"` para evitar armazenamento remoto desnecessário. Retornar uma Object URL compatível com o player atual, encapsulando PCM cru em WAV quando necessário.

Fallbacks são tentados no cliente na mesma política de erros da imagem, filtrando antes pela voz e formato necessários. Se a voz escolhida não existir no modelo seguinte, não substituir a voz silenciosamente. Se não houver fallback compatível, mostrar erro e sugerir escolher outra voz/modelo. O nome do modelo usado é incluído na resposta ao chamador.

### Decisions

`POST /api/v1/decisions` recebe `model`, `questions` e `state`, usando o mesmo contrato tipado da função atual. Converter os `inputBlocks` Gemini para texto e partes OpenRouter (`image_url`, `input_audio`, `video_url`, `file`). As perguntas atuais usam apenas `choice`, `score` e `noul`, compatíveis com a API.

Fallbacks são tentados no cliente porque a rota Decisions usa um `model`. Modelos que não suportam todos os tipos de mídia do pedido são ignorados antes do envio. Em falha de todos os modelos, retornar `null`, preservando a decisão por regras locais. Em `AbortError`, propagar o cancelamento.

## Segurança, custos e erros

- A chave só aparece em `Authorization: Bearer`; nunca em URL, logs, texto de status ou persistência do catálogo.
- Não imprimir payloads completos com chaves ou dados pessoais.
- Mostrar preço de entrada/saída por milhão de tokens quando o catálogo oferecer esses campos. Para imagens e voz, usar as unidades fornecidas pelos catálogos dedicados.
- `max_price` aplica-se apenas às unidades documentadas. O painel não deve sugerir que limita todo o custo de uma sessão.
- O texto das preferências explica a diferença entre `data_collection: deny` (não treinar nos dados) e `zdr: true` (sem retenção).
- Autenticação inválida (`401`) interrompe tentativas e orienta a pessoa a revisar a chave; não tentar todos os fallbacks com a mesma credencial inválida.
- Cancelamento respeita o `AbortSignal` em todas as rotas e interrompe novas tentativas.
- O catálogo tem cache em memória por sessão e timestamp visível, com botão “Atualizar modelos”. Não salvar catálogos extensos no `localStorage`.

## Abordagens consideradas

1. **Abas por função com roteamento global (escolhida):** cinco rotas nativas e um adaptador compartilhado de políticas. Mantém a interface simples e as capacidades explícitas.
2. **Cartões empilhados com política por função:** mais flexível para exceções, mas duplicaria controles e dificultaria manter uma política coerente.
3. **Catálogo central separado das atribuições:** melhor para exploração, porém exigiria mais navegação e perderia o contexto da função durante a seleção.
4. **Somente ampliar o campo atual para Chat Completions:** mais barata, mas não atenderia Imagem, Voz e Decisions e foi rejeitada.

## Decisões técnicas deixadas ao implementador

- Nomes exatos de módulos internos, desde que separados por responsabilidade: preferências, catálogo, roteamento, APIs multimodais e componentes de seleção.
- Virtualização ou janelamento da lista se o número de modelos prejudicar a responsividade; sem dependência nova apenas para isso.
- Texto curto dos badges e agrupamento dos detalhes avançados, respeitando o estilo visual atual.
- Número máximo de fallbacks por função: até **3**, para manter custos e latência previsíveis.
- Limite de busca web: `max_uses: 3` e `max_results: 5`, editáveis posteriormente se necessário.

## Critérios de aceite

- O catálogo retorna todos os modelos e os filtra por função sem perder variantes de catálogo como `:free`.
- Cada aba salva principal e até três fallbacks; a ordem é respeitada.
- Chat e Canvas enviam `models` e preferências corretas, exibindo o modelo usado.
- Imagem gera e edita por `/images`, sem enviar referência a modelos incompatíveis.
- TTS lista vozes e formatos reais e produz áudio reproduzível por `/audio/speech`.
- Decisions usa `/decisions`, responde no formato atual e cai para regras locais apenas quando necessário.
- Roteamento global não envia campos não suportados para cada API.
- Modelos retirados, voz incompatível, falta de chave, `401`, `429` e cancelamento produzem comportamento explícito e seguro.
- Sem chave OpenRouter, todos os caminhos Gemini permanecem como estavam.
- Testes unitários cobrem filtros, migração, corpos das requisições, fallbacks e cancelamento; o build de produção termina sem erros.

## Referências oficiais consultadas

- [Modelos](https://openrouter.ai/docs/guides/overview/models)
- [Variantes de modelos](https://openrouter.ai/docs/guides/routing/model-variants/overview)
- [Model fallbacks](https://openrouter.ai/docs/guides/routing/model-fallbacks)
- [Provider routing](https://openrouter.ai/docs/guides/routing/provider-selection)
- [Image Generation](https://openrouter.ai/docs/guides/overview/multimodal/image-generation)
- [Text-to-Speech](https://openrouter.ai/docs/guides/overview/multimodal/tts)
- [Multimodal Decisions](https://openrouter.ai/docs/guides/community/multimodal-decisions)
- [Web Search server tool](https://openrouter.ai/docs/guides/features/server-tools/web-search)
