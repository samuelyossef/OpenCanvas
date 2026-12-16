# Canvas: revisão, colunas inteligentes e comparação — design

Data: 2026-12-15
Status: aprovado em conversa (plano integrado)

## Intenção

Transformar o Canvas de um editor que reescreve o documento inteiro em uma
bancada de revisão: julgar cada item (linha de planilha ou parágrafo), comparar
com o original e aplicar só o que for aprovado. O caso de referência é a revisão
de contabilidade com Jev: uma pergunta por transação, confiança por resposta,
divergências primeiro, incerteza vai para uma pessoa, nada é alterado sozinho.

## Capacidades e fases

1. **Base** — versões do Canvas, desfazer e comparação com versão anterior.
2. **Coluna inteligente** — preencher ou revisar uma coluna de planilha avaliando
   cada linha separadamente, com presets (Urgência, Categoria, Sim/Não) e regra
   livre com plano aprovado.
3. **Documento** — sugestões por parágrafo com motivo e diff, aceitar/rejeitar,
   substituição em massa com prévia.
4. **Planilhas** — criar planilha, criação por instrução e transformações em massa.
5. **Comparar arquivos** — opcional, dois uploads.

## Arquitetura

- `src/lib/canvasVersions.js` (puro): snapshots podados por quantidade e tamanho.
- `src/lib/textDiff.js` (puro): diff de linhas por LCS, com resumo.
- `src/lib/canvasSpreadsheet.js`: ler tabela e escrever coluna no Markdown.
- `src/services/columnFill.js` (puro): plano, perguntas, veredito, CSV, estado da linha.
- `src/services/decisionsClient.js`: Decisions no OpenRouter ou Gemini, resposta normalizada.
- `src/services/columnFillPlan.js`: regra livre → plano JSON (uma chamada de texto).
- `src/components/CanvasComparePanel.jsx`: histórico, diff e restaurar.
- `src/components/ColumnFillPanel.jsx`: regra, plano, progresso, tabela de revisão,
  aplicar, exportar CSV e desfazer.

## Decisões

- Coluna nova por padrão; sobrescrever exige confirmação.
- Presets não gastam chamada de planejamento; regra livre mostra o plano antes.
- Veredito "precisa de humano" quando confiança < 0,50, empate < 0,15 ou a
  pergunta "há informação suficiente?" < 0,5.
- Nota (score) vira rótulo pelo bucket de maior probabilidade; a nota esperada
  aparece como detalhe.
- Uma chamada de decisão por linha, 3 em paralelo, teto de 200 linhas por rodada.
- Falha isolada vira "erro" e a rodada segue; 401 e cancelamento param tudo.
- Sem chave/modelo de decisions no OpenRouter, usa Gemini; sem nenhum, avisa.
- Snapshots automáticos em ação rápida, chat do Canvas, aplicação de revisão e
  restauração; edição manual usa "Salvar versão".
- Versões ficam em `canvasData.versions`, podadas (6 por conversa e orçamento de
  caracteres) e persistidas por `sanitizeChatsForStorage`.

## Não-objetivos

- Reescrever tudo automaticamente sem aprovação.
- Regras que dependem de outras linhas (duplicadas, totais) na v1.
- Sincronizar com QuickBooks/Xero; a entrada é uma tabela do Canvas.
- Enviar conteúdo do documento a qualquer serviço além da chamada de julgamento.

## Aceite

- Comparar mostra apenas o que mudou; restaurar volta ao conteúdo exato.
- Tabela de 30 linhas → coluna Urgência aplicada, incertos marcados, desfazer ok.
- Cancelar no meio não escreve nada; 401 para com mensagem clara.
- Rodada só-Gemini funciona.
- `npm test` e `npm run build` verdes.
