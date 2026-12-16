# Canvas XLSX Viewer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Exibir tabelas Markdown do Preview do Canvas como planilhas XLSX em tela cheia, com grade, cabeçalhos, números de linha, zoom, busca e abas, sem alterar o Markdown persistido.

**Architecture:** Um utilitário puro converte as tabelas já extraídas do Markdown em um `ArrayBuffer` XLSX. Um componente React carregado sob demanda transforma esse buffer em uma URL temporária para o `extend-hq/xlsx-viewer`; o Canvas ativa esse componente e troca o contêiner editorial por um contêiner flexível de tela cheia somente quando houver tabela no Preview.

**Tech Stack:** React 18, JavaScript/JSX, Vite 5, Tailwind CSS 4, `@extend-ai/react-xlsx`, SheetJS 0.20.3, testes nativos `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-15-canvas-xlsx-viewer-design.md`

## Global Constraints

- Aplicar somente ao Preview do Canvas; não alterar `DataTableBlockView` nem as tabelas do chat.
- Não editar células diretamente e não alterar o formato persistido de `canvasData`.
- Quando houver texto e tabela, o Preview prioriza a planilha e todo o texto permanece na aba Editor.
- Cada tabela Markdown vira uma aba XLSX; nomes devem ser válidos, únicos e ter no máximo 31 caracteres.
- Usar SheetJS 0.20.3 da distribuição oficial, não o `xlsx@0.18.5` desatualizado do npm.
- O projeto não é um repositório Git; não inicializar Git nem criar commits como parte desta implementação.
- Não adicionar framework de testes: usar `node:test` e `node:assert/strict` do Node 24 já instalado.

## Review Focus

- Valores iniciados por `=`, `+`, `-` ou `@`: devem permanecer texto literal, nunca fórmulas ativas; coberto por `keeps formula-like cells as literal strings` na Task 1.
- Tabelas dentro de blocos de código: não devem virar planilhas; coberto por `ignores markdown tables inside fenced code blocks` na Task 1.
- Títulos longos, duplicados ou com `[]:*?/\\`: devem gerar nomes de abas válidos e únicos; coberto por `sanitizes and deduplicates sheet names` na Task 1.
- Células vazias, acentos e caracteres XML como `&` e `<`: devem sobreviver à conversão; coberto por `round-trips empty and special-character cells` na Task 1.
- Alternância Preview/Editor e documentos mistos: nenhum texto pode ser apagado e o Editor deve recuperar o layout editorial; coberto pela verificação de navegador na Task 2, Steps 8–9.

---

### Task 1: Conversão testável de Markdown para XLSX

**Files:**
- Create: `src/lib/canvasSpreadsheet.js`
- Create: `src/lib/canvasSpreadsheet.test.js`
- Modify: `package.json`
- Modify: `package-lock.json`

**Interfaces:**
- Consumes: `extractMarkdownTables(text)` e `stripInlineMarkdown(value)` de `src/lib/utils.js`.
- Produces: `hasCanvasTables(content: string): boolean`.
- Produces: `createCanvasWorkbook(content: string, title?: string): ArrayBuffer | null`; retorna `null` quando não houver tabela.

- [ ] **Step 1: Instalar a versão mantida do SheetJS**

Run:

```powershell
npm install xlsx@https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz
npm ls xlsx
```

Expected: `xlsx@0.20.3` instalado e registrado em `package.json`/`package-lock.json`.

- [ ] **Step 2: Escrever os testes que devem falhar**

Criar `src/lib/canvasSpreadsheet.test.js` com `node:test` e estas verificações:

```js
test("detects tables in mixed canvas content", () => {
  assert.equal(hasCanvasTables("Texto\n\n| A | B |\n| --- | --- |\n| 1 | 2 |"), true);
  assert.equal(hasCanvasTables("Somente texto"), false);
});

test("ignores markdown tables inside fenced code blocks", () => {
  const content = "```md\n| A | B |\n| --- | --- |\n| 1 | 2 |\n```";
  assert.equal(hasCanvasTables(content), false);
  assert.equal(createCanvasWorkbook(content), null);
});

test("round-trips empty and special-character cells", () => {
  // Gerar uma tabela com **Receita**, célula vazia, "A & B <Q1>" e acentos.
  // Ler o ArrayBuffer com XLSX.read e comparar cabeçalhos e valores por aoa_to_sheet.
});

test("keeps formula-like cells as literal strings", () => {
  // Para =1+1, +1, -1 e @texto, confirmar cell.t === "s" e cell.f === undefined.
});

test("sanitizes and deduplicates sheet names", () => {
  // Com título "Receita/2026", a primeira aba é "Receita-2026".
  // Com título "Tabela 2" e duas tabelas, os nomes finais devem ser diferentes.
  // Um título longo deve ficar com <= 31 caracteres mesmo após o sufixo de unicidade.
  // Nenhum nome pode conter []:*?/\.
});

test("creates one worksheet per markdown table", () => {
  // Duas tabelas no conteúdo produzem SheetNames.length === 2 e preservam sua ordem.
});
```

- [ ] **Step 3: Executar os testes e confirmar a falha**

Run: `node --test src/lib/canvasSpreadsheet.test.js`
Expected: FAIL com `Cannot find module './canvasSpreadsheet.js'`.

- [ ] **Step 4: Implementar o utilitário mínimo**

Em `src/lib/canvasSpreadsheet.js`:

1. `hasCanvasTables(content)` retorna `extractMarkdownTables(content).length > 0`.
2. `createCanvasWorkbook(content, title = "Planilha")` reutiliza a mesma extração e retorna `null` para uma lista vazia.
3. Para cada tabela, criar uma matriz `[headers, ...rows]`, aplicando `stripInlineMarkdown` a cada célula e preservando vazios como `""`.
4. Converter a matriz com `XLSX.utils.aoa_to_sheet`; strings não devem ser transformadas em fórmulas.
5. Sanitizar o título substituindo `[]:*?/\\` por `-`, removendo espaços das extremidades e limitando a 31 caracteres. Usar `Tabela 1` como fallback e `Tabela 2`, `Tabela 3`... nas tabelas seguintes, garantindo unicidade após o limite de caracteres.
6. Gerar com `XLSX.write(workbook, { type: "array", bookType: "xlsx" })` e retornar o `ArrayBuffer`.

- [ ] **Step 5: Executar os testes e confirmar o sucesso**

Run: `node --test src/lib/canvasSpreadsheet.test.js`
Expected: todos os testes PASS, sem warnings de fórmula ou falhas de round-trip.

- [ ] **Step 6: Adicionar o script de teste**

Adicionar `"test": "node --test src/lib/canvasSpreadsheet.test.js"` a `package.json`.

Run: `npm test`
Expected: o mesmo conjunto de testes PASS pelo script do projeto.

---

### Task 2: Viewer sob demanda e Canvas em tela cheia

**Files:**
- Create: `src/components/CanvasSpreadsheetView.jsx`
- Create by CLI: `src/components/extend/xlsx-viewer.*` e eventuais dependências de UI geradas pelo registry
- Modify: `src/components/CanvasDocumentView.jsx`
- Modify: `src/App.jsx`
- Modify: `vite.config.js`
- Modify: `package.json`
- Modify: `package-lock.json`
- Modify if generated by CLI: `src/index.css`

**Interfaces:**
- Consumes: `hasCanvasTables(content)` e `createCanvasWorkbook(content, title)` da Task 1.
- Produces: `CanvasSpreadsheetView({ content: string, title: string }): ReactElement`, exportação default.
- Consumes: `CanvasDocumentView` passa a receber `isSpreadsheetPreview: boolean` além das props atuais.
- Produces: `isSpreadsheetPreview = canvasTab === "preview" && mode !== "image" && hasCanvasTables(content)` em `App.jsx`.

- [ ] **Step 1: Instalar o componente indicado pelo usuário**

Run: `npx @21st-dev/cli add extend-hq/xlsx-viewer`

Expected: `XlsxViewerPreview` e suas dependências instalados, sem substituir arquivos existentes não relacionados. Se o CLI exigir uma credencial ou estiver indisponível, executar a via oficial equivalente `npx shadcn@latest add @extend/xlsx-viewer`, mantendo o mesmo `XlsxViewerPreview` e todos os recursos do desenho. Registrar a fallback no resultado final. Se nenhuma via disponibilizar o componente completo, interromper e informar o bloqueio; não criar uma tabela HTML substituta nem trocar por um viewer básico sem busca/abas.

- [ ] **Step 2: Aplicar a configuração Vite exigida pelo viewer**

Em `vite.config.js`, preservar os plugins existentes e adicionar:

```js
optimizeDeps: {
  exclude: [
    "@extend-ai/react-xlsx",
    "@extend-ai/react-xlsx/vanilla",
    "@extend-ai/react-xlsx/internal",
  ],
  include: ["react", "react-dom", "react-dom/client", "react/jsx-runtime"],
},
```

Se o código gerado usar `@/`, configurar o alias para `src` com `path.resolve`/`fileURLToPath`; preservar as adaptações de tema do CLI sem apagar `@import "tailwindcss"`.

- [ ] **Step 3: Criar `CanvasSpreadsheetView` com ciclo de vida da URL**

No componente default `CanvasSpreadsheetView({ content, title })`:

1. Calcular o workbook com `useMemo(() => createCanvasWorkbook(content, title), [content, title])`.
2. Em `useEffect`, criar um `Blob` XLSX e `URL.createObjectURL`, atualizar o estado da URL e revogar essa mesma URL no cleanup e na troca de conteúdo.
3. Enquanto a URL não existir, mostrar `Preparando planilha…`; se não houver workbook, não renderizar o viewer.
4. Para o componente do registry, renderizar `XlsxViewerPreview` com `src`, `fileName={`${title || "planilha"}.xlsx`}`, `showUpload={false}`, `showDownload`, tema claro funcional e `className="h-full! min-h-0 w-full rounded-none border-0"`.
5. Garantir que a aba da primeira planilha permaneça visível mesmo com uma única tabela; com várias tabelas, as abas seguem a ordem do Markdown.
6. Não oferecer upload nem edição de células; manter download XLSX, zoom, busca e seleção somente leitura.

- [ ] **Step 4: Carregar a planilha somente quando necessário**

Em `CanvasDocumentView.jsx`, importar `lazy` e `Suspense`, declarar o lazy import de `./CanvasSpreadsheetView` fora do componente e adicionar a prop `isSpreadsheetPreview`.

Quando ela for verdadeira, retornar apenas:

```jsx
<div className="h-full min-h-0 w-full">
  <Suspense fallback={<div className="grid h-full place-items-center text-sm text-neutral-400">Carregando planilha…</div>}>
    <CanvasSpreadsheetView content={canvasData?.content || ""} title={canvasData?.title || "Planilha"} />
  </Suspense>
</div>
```

Manter imagem, Editor e documentos sem tabela no fluxo atual.

- [ ] **Step 5: Derivar o modo planilha em `App.jsx`**

Importar `hasCanvasTables` e criar próximo a `isPureTextCanvas`:

```js
const isSpreadsheetPreview = useMemo(
  () =>
    canvasTab === "preview" &&
    activeChat?.canvasData?.mode !== "image" &&
    hasCanvasTables(activeChat?.canvasData?.content || ""),
  [canvasTab, activeChat?.canvasData?.mode, activeChat?.canvasData?.content]
);
```

Passar `isSpreadsheetPreview={isSpreadsheetPreview}` para `CanvasDocumentView`.

- [ ] **Step 6: Trocar o contêiner editorial somente no modo planilha**

No contêiner atualmente definido como `min-h-0 flex-1 overflow-y-auto px-4 py-8 sm:px-8 sm:py-12`:

- quando `isSpreadsheetPreview` for falso, manter todas as classes atuais;
- quando for verdadeiro, usar `min-h-0 w-full flex-1 overflow-hidden p-0`, sem padding responsivo e sem rolagem externa;
- manter a barra Preview/Editor e o chat flutuante existentes.

Expected: o viewer ocupa toda a área entre a barra do Canvas e a borda inferior da viewport; documentos comuns permanecem com `max-w-[740px]` e padding editorial.

- [ ] **Step 7: Rodar testes e build de produção**

Run:

```powershell
npm test
npm run build
```

Expected: testes PASS e Vite build concluído sem erros de imports, aliases, workers ou WASM.

- [ ] **Step 8: Verificar a grade real no navegador**

Iniciar `npm run dev -- --host 127.0.0.1` e abrir a aplicação no navegador. Usar uma sessão de teste isolada; se não for possível, salvar o valor anterior de `espaco_branco_chats_v2` e restaurá-lo ao final, sem apagar conversas do usuário. Carregar uma conversa local cuja `canvasData.content` contenha:

```md
Texto preservado no Editor.

| Metric | Q1 | Q2 | Q3 | Q4 |
| --- | ---: | ---: | ---: | ---: |
| Revenue | 128000 | 151000 | 169000 | 184000 |
| Cost | 47000 | 52000 | 61000 | 64000 |
| Gross profit | 81000 | 99000 | 108000 | 120000 |
```

Abrir o Canvas pela ação existente da mensagem. Expected: colunas A–E visíveis, linhas numeradas, células vazias e linhas de grade além dos dados, zoom/busca funcionais, aba da planilha visível, nenhum limite de 740 px e nenhuma barra de rolagem do documento externo.

- [ ] **Step 9: Verificar preservação e responsividade**

1. Alternar para Editor: todo o texto introdutório e o Markdown original devem estar intactos; o padding editorial deve voltar.
2. Voltar ao Preview: a planilha deve ser recriada sem erro e sem acumular URLs de blob após repetir a alternância.
3. Adicionar uma segunda tabela no Editor: duas abas devem aparecer na ordem correta.
4. Remover todas as tabelas: o Preview editorial normal deve voltar.
5. Testar viewport desktop e estreita: a grade deve usar rolagem interna, sem estourar a página nem bloquear Preview/Editor.
6. Conferir console: nenhum erro de WASM/worker, React ou `URL.revokeObjectURL`.

---

### Task 3: Verificação final e escopo entregue

**Files:**
- Review: `src/lib/canvasSpreadsheet.js`
- Review: `src/lib/canvasSpreadsheet.test.js`
- Review: `src/components/CanvasSpreadsheetView.jsx`
- Review: `src/components/CanvasDocumentView.jsx`
- Review: `src/App.jsx`
- Review: `vite.config.js`
- Review: `package.json`

**Interfaces:**
- Consumes: toda a implementação das Tasks 1–2.
- Produces: evidência final de testes, build e comportamento visual; nenhuma nova API.

- [ ] **Step 1: Revisar os arquivos alterados e gerados**

Como não há Git no projeto, revisar diretamente os arquivos listados no plano e confirmar que `DataTableBlockView`, chat, persistência e exportação Markdown não foram alterados, que nenhuma configuração/chave API foi gravada e que arquivos preexistentes não relacionados não foram sobrescritos pelo CLI.

- [ ] **Step 2: Executar a verificação completa**

Run:

```powershell
npm test
npm run build
npm ls xlsx @extend-ai/react-xlsx
```

Expected: testes e build PASS; SheetJS `0.20.3`; viewer oficial instalado uma única vez na árvore.

- [ ] **Step 3: Registrar o resultado**

Informar arquivos alterados, comportamento verificado no navegador, eventual fallback do registry e qualquer limitação restante. Não declarar conclusão sem as saídas reais dos comandos e da inspeção visual.
