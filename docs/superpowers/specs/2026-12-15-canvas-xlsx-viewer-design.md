# Planilhas no Canvas com XLSX Viewer

Data: 2026-12-15
Status: aprovado pelo usuário

## Intenção

Quando o Canvas contiver uma tabela criada pela aplicação, apresentá-la como uma planilha semelhante à referência fornecida: cabeçalhos de colunas A, B, C..., números de linha, células vazias, linhas de grade, zoom, busca e abas de planilha. A planilha deve ocupar toda a área útil do Canvas, e não a coluna de leitura de 740 px usada por documentos.

## Escopo

- Alterar somente o Preview do Canvas; tabelas exibidas no chat permanecem inalteradas.
- Detectar tabelas Markdown no conteúdo atual do Canvas.
- Converter as tabelas para um workbook XLSX em memória, sem modificar o Markdown salvo.
- Exibir cada tabela como uma aba do workbook.
- Remover o limite de 740 px e usar toda a largura e altura disponíveis abaixo da barra Preview/Editor quando houver planilha.
- Preservar todo o conteúdo original na aba Editor. Quando houver texto e tabela, o Preview prioriza a planilha e o texto permanece acessível no Editor.
- Manter os dados existentes e os fluxos atuais de geração e edição pelo chat do Canvas.
- Validar com testes da conversão/deteção, build de produção e inspeção visual no navegador.

## Fora de escopo

- Edição direta de células: o componente indicado é um visualizador; a edição continua no Editor Markdown.
- Alteração das tabelas do chat principal.
- Persistência de um arquivo XLSX separado ou alteração do formato atual das conversas.
- Novos recursos não solicitados, como colaboração, fórmulas criadas pela interface ou importação de planilhas pelo Canvas.

## Restrições e estado atual

- O projeto usa Vite, React 18, JavaScript/JSX e Tailwind CSS 4.
- `CanvasDocumentView` limita o documento a `max-w-[740px]` e usa `FormattedText` no Preview.
- `FormattedText` já identifica tabelas Markdown e usa `DataTableBlockView`.
- `extractMarkdownTables` e `parseMarkdownTableLines` já fornecem cabeçalhos, linhas e alinhamentos.
- O contêiner externo do Canvas em `App.jsx` possui rolagem e padding de documento, que precisam ser substituídos apenas no modo planilha.
- O `extend-hq/xlsx-viewer` consome um workbook XLSX; portanto, é necessária uma conversão dos dados Markdown antes da renderização.

## Abordagens consideradas

### 1. Integrar `extend-hq/xlsx-viewer` — escolhida

Instalar o componente pela via indicada pelo usuário (`npx @21st-dev/cli add extend-hq/xlsx-viewer`), adaptar o resultado ao projeto Vite e converter as tabelas Markdown para XLSX em memória. Oferece a grade e os recursos de planilha da referência. O custo é adicionar dependências e uma etapa de conversão.

### 2. Estilizar `DataTableBlockView`

Criaria apenas uma aparência semelhante, com menos dependências, mas não entregaria o comportamento e os recursos do visualizador solicitado. Por isso foi descartada.

## Implementação decidida

- Adicionar um modo derivado de planilha ao Preview, sem introduzir um novo formato persistido em `canvasData`.
- Isolar a conversão Markdown → workbook em uma função testável.
- Criar o workbook como `ArrayBuffer`/URL temporária para o viewer e liberar qualquer URL criada ao atualizar ou desmontar.
- Manter o comportamento atual para Canvas sem tabelas, imagens e Editor Markdown.
- Ajustar o contêiner do Canvas para `h-full`, `w-full`, `min-h-0` e rolagem interna do viewer no modo planilha; retirar padding e rolagem externos somente nesse modo.
- Nomear as abas a partir do título quando possível e usar nomes únicos e válidos para XLSX.
- Se o comando do 21st-dev não for compatível com o projeto ou estiver indisponível, usar a distribuição oficial equivalente do componente e registrar a adaptação, sem substituir silenciosamente o viewer por uma tabela própria.

## Critérios de aceite

1. Uma tabela Markdown no Canvas aparece como grade de planilha, não como tabela HTML editorial.
2. A grade mostra cabeçalhos de colunas, números de linhas, células e linhas de grade, inclusive além dos dados preenchidos.
3. A planilha preenche a largura e a altura úteis do Canvas em desktop e permanece utilizável em telas menores.
4. Documentos sem tabela mantêm exatamente o fluxo editorial atual.
5. O Markdown original permanece intacto e editável na aba Editor.
6. Várias tabelas aparecem em abas distintas.
7. A conversão trata células vazias, caracteres especiais e conteúdo Markdown inline sem comprometer os dados.
8. Testes e build de produção passam, e o resultado visual é verificado no navegador.
