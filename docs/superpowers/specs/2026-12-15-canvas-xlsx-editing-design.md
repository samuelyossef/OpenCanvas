# Edição de células no Canvas

Data: 2026-12-15
Status: aguardando aprovação

## Intenção

Com o Canvas em modo planilha, clicar em **Editor** deve abrir a mesma grade XLSX em modo editável, para alterar células diretamente. As alterações precisam voltar para o documento, de modo que Preview, exportação e o Markdown continuem consistentes.

## Decisão principal

As edições atualizam o **Markdown das tabelas** (escolha do usuário), não um arquivo XLSX paralelo. O texto fora das tabelas é preservado; o Preview continua somente leitura.

## Comportamento

- **Preview**: grade XLSX somente leitura, como hoje.
- **Editor com tabelas**: grade XLSX editável (duplo clique ou digitação na célula, Enter confirma, Esc cancela).
- **Salvamento**: automático, ~350 ms após a última alteração confirmada e no momento em que o editor é fechado/trocado. Não há botão "Salvar".
- **Editor sem tabelas**: permanece o editor Markdown atual.
- **Alternância Editor → Planilha/Markdown**: no Editor de documentos com tabela, um seletor secundário **Planilha | Markdown** (padrão Planilha) mantém o texto fora das tabelas editável. Sem ele, o texto ficaria inacessível.
- **Aba única** continua visível; várias tabelas continuam em abas na ordem do Markdown.

## O que volta para o Markdown

- Valores de células e cabeçalhos, na ordem das abas.
- Alinhamento das colunas existentes.
- Markdown inline (negrito, link, código) de células **não alteradas** é mantido; apenas células efetivamente editadas passam a ter texto simples.
- Células vazias, caracteres especiais e `|` são escapados/desescapados corretamente.

## Fora de escopo / limitações registradas

- Estilos, cores, fórmulas e formatação numérica do Excel não são persistidos no Markdown; a célula guarda o valor exibido.
- Criar/excluir abas não reescreve a estrutura do documento. Abas extras viram tabelas novas ao final; tabelas sem aba correspondente ficam intactas.
- Linhas/colunas totalmente vazias nas extremidades são descartadas para não gerar Markdown ruidoso.
- Texto e tabela continuam vindo do mesmo `canvasData.content`; nenhum novo formato persistido é criado.

## Implementação proposta

1. `src/lib/canvasSpreadsheet.js`
   - `workbookBufferToTables(buffer)`: lê o snapshot XLSX e devolve `[{ headers, rows }]`.
   - `applyTablesToMarkdown(content, tables)`: localiza os blocos de tabela no Markdown bruto (ignorando cercas de código), substitui cada bloco preservando o restante do texto, o alinhamento e o Markdown inline de células inalteradas; acrescenta tabelas novas ao final quando houver mais abas que tabelas.
   - Ajustar `parseMarkdownTableLines` em `src/lib/utils.js` para dividir apenas em `|` não escapados e desescapar `\|`, garantindo ida e volta de células com pipe.
2. `src/components/extend/xlsx-viewer.tsx`
   - Propagar `readOnly` e `onWorkbookChange` por `XlsxViewerPreview` → `XlsxViewerContent` → `XlsxWorkbookLoadedViewer` → `XlsxWorkbookSurface`.
   - O controlador passa a usar `readOnly: false` quando editável e a exportar o snapshot após a edição (debounce + flush ao desmontar).
   - Nenhuma mudança no visual ou nos recursos da grade.
3. `src/components/CanvasSpreadsheetView.jsx`
   - Aceitar `editable` e `onContentChange`.
   - Manter o workbook local durante a sessão de edição e ignorar o eco do próprio conteúdo salvo, para não remontar o viewer a cada célula.
   - Aplicar o snapshot ao Markdown e emitir apenas quando o conteúdo realmente mudar.
4. `src/App.jsx` e `src/components/CanvasDocumentView.jsx`
   - Derivar o modo planilha independentemente da aba; `editable` somente em Editor + visão Planilha.
   - Estado `canvasEditorView` (`sheet` | `markdown`) e seletor no cabeçalho do Canvas.
   - Manter o contêiner em tela cheia para Preview e Editor quando houver tabela.

## Testes

- Unitários: snapshot → tabelas; substituição de célula; preservação de texto, alinhamento e negrito; múltiplas tabelas; abas extras; pipe escapado; documento sem tabela.
- `npm test` e `npm run build`.
- Navegador: editar célula no Editor, conferir Preview, reabrir o documento e confirmar persistência; alternar Planilha/Markdown; testar em viewport estreita; console sem erros.

## Critérios de aceite

1. Com tabela, o botão Editor abre a grade editável.
2. Uma célula editada aparece no Preview após o salvamento automático.
3. Texto fora das tabelas e Markdown inline de células não editadas permanecem.
4. O seletor Planilha/Markdown permite voltar ao Markdown completo.
5. Preview continua somente leitura; documentos sem tabela não mudam.
6. Testes e build passam.
