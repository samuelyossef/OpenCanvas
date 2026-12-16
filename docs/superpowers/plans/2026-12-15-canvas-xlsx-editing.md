# Canvas XLSX Editing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Permitir editar células da planilha XLSX no botão **Editor** do Canvas e salvar as alterações de volta no Markdown das tabelas, mantendo Preview, exportação e texto externo consistentes.

**Architecture:** O viewer oficial ganha um modo editável (`readOnly: false`) e emite um snapshot do workbook após cada edição confirmada. Um utilitário puro converte o snapshot em tabelas e reescreve apenas os blocos de tabela do Markdown, preservando texto fora das tabelas, alinhamento e Markdown inline de células não editadas. O Editor alterna entre grade (padrão) e Markdown por um seletor secundário.

**Tech Stack:** React 18, JavaScript/JSX, Vite 6, Tailwind CSS 4, `@extend-ai/react-xlsx` 0.24.4, SheetJS 0.20.3, testes nativos `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-15-canvas-xlsx-editing-design.md`

## Global Constraints

- Alterar somente documentos do Canvas que contenham tabelas; `DataTableBlockView` e as tabelas do chat não mudam.
- `canvasData.content` (Markdown) continua sendo a única fonte persistida; nenhum campo ou formato novo é criado.
- Preview permanece somente leitura; a edição existe apenas na aba Editor e na visão Planilha.
- Texto fora das tabelas, ordem das tabelas e alinhamento das colunas são preservados.
- O projeto não é um repositório Git; não inicializar Git nem criar commits.
- Não adicionar dependências nem framework de testes; usar `node:test`/`node:assert/strict` e os pacotes já instalados.
- Células com `=`, `+`, `-`, `@` continuam texto literal, nunca fórmulas.

## Review Focus

- Editar uma célula e trocar para Preview antes do debounce: o valor deve aparecer mesmo assim; coberto pela verificação de navegador na Task 4.
- Célula contendo `|`: não pode deslocar colunas depois de salvar e reabrir; coberto por `round-trips pipes through markdown` na Task 1.
- Célula não editada com `**negrito**`, link ou código: a formatação deve permanecer; coberto por `preserves inline markdown of untouched cells` na Task 1.
- Texto antes/depois e segunda tabela: nada pode ser duplicado, apagado ou reordenado; coberto por `replaces only the matching table blocks` na Task 1.
- Digitar em uma célula ou redimensionar colunas: o viewer não pode remontar nem perder o foco a cada salvamento; coberto pela verificação de navegador na Task 4.

---

### Task 1: Ida e volta Markdown ↔ snapshot XLSX

**Files:**
- Modify: `src/lib/utils.js` (`parseMarkdownTableLines`, linhas 433–456)
- Modify: `src/lib/canvasSpreadsheet.js`
- Modify: `src/lib/canvasSpreadsheet.test.js`

**Interfaces:**
- Consumes: `parseMarkdownTableLines(lines)`, `tableToMarkdown(headers, rows, alignments)`, `stripInlineMarkdown(value)` de `src/lib/utils.js`.
- Produces: `workbookBufferToTables(buffer: ArrayBuffer | Uint8Array): Array<{ headers: string[], rows: string[][] }>`.
- Produces: `applyTablesToMarkdown(content: string, tables: Array<{ headers: string[], rows: string[][] }>): string`.
- Mantém: `createCanvasWorkbook(content, title)` e `hasCanvasTables(content)`.

- [ ] **Step 1: Escrever os testes que devem falhar**

Acrescentar a `src/lib/canvasSpreadsheet.test.js` (importando também `parseMarkdownTableLines` e `tableToMarkdown` de `./utils.js`, e `applyTablesToMarkdown`, `workbookBufferToTables` do módulo em teste):

```js
test("splits table rows on unescaped pipes only", () => {
  const parsed = parseMarkdownTableLines([
    "| A\\|B | C |",
    "| --- | --- |",
    "| x\\|y | z |",
  ]);
  assert.deepEqual(parsed.headers, ["A|B", "C"]);
  assert.deepEqual(parsed.rows, [["x|y", "z"]]);
});

test("reads edited cells from an exported workbook snapshot", () => {
  const buffer = createCanvasWorkbook("| A | B |\n| --- | --- |\n| 1 | 2 |");
  const workbook = XLSX.read(buffer, { type: "array" });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  sheet.B2 = { t: "s", v: "editado" };
  const snapshot = XLSX.write(workbook, { type: "array", bookType: "xlsx" });
  assert.deepEqual(workbookBufferToTables(snapshot), [
    { headers: ["A", "B"], rows: [["1", "editado"]] },
  ]);
});

test("replaces only the matching table blocks", () => {
  const content = [
    "Introdução preservada.",
    "",
    "| A | B |",
    "| --- | --- |",
    "| 1 | 2 |",
    "",
    "Texto do meio.",
    "",
    "| C | D |",
    "| ---: | --- |",
    "| 3 | 4 |",
    "",
    "Conclusão preservada.",
  ].join("\n");
  const next = applyTablesToMarkdown(content, [
    { headers: ["A", "B"], rows: [["1", "25"]] },
    { headers: ["C", "D"], rows: [["3", "4"]] },
  ]);
  assert.match(next, /Introdução preservada\./);
  assert.match(next, /Texto do meio\./);
  assert.match(next, /Conclusão preservada\./);
  assert.match(next, /\| A \| B \|\n\| --- \| --- \|\n\| 1 \| 25 \|/);
  assert.match(next, /\| C \| D \|\n\| ---: \| --- \|\n\| 3 \| 4 \|/);
  assert.equal(next.indexOf("Texto do meio.") < next.indexOf("| C | D |"), true);
});

test("preserves inline markdown of untouched cells", () => {
  const content = [
    "| **Métrica** | Link |",
    "| --- | --- |",
    "| **Receita** | [fonte](https://exemplo.com) |",
  ].join("\n");
  const next = applyTablesToMarkdown(content, [
    { headers: ["Métrica", "Link"], rows: [["Receita", "[fonte](https://exemplo.com)"]] },
  ]);
  assert.match(next, /\*\*Métrica\*\*/);
  assert.match(next, /\*\*Receita\*\*/);
  assert.match(next, /\[fonte\]\(https:\/\/exemplo\.com\)/);
});

test("round-trips pipes through markdown", () => {
  const next = applyTablesToMarkdown("| A |\n| --- |\n| 1 |", [
    { headers: ["A|B"], rows: [["x|y"]] },
  ]);
  assert.match(next, /\\\|/);
  const parsed = parseMarkdownTableLines(next.split("\n"));
  assert.deepEqual(parsed.headers, ["A|B"]);
  assert.deepEqual(parsed.rows, [["x|y"]]);
});

test("appends extra sheets and leaves unmatched tables intact", () => {
  const content = "| A |\n| --- |\n| 1 |\n\n| B |\n| --- |\n| 2 |";
  const appended = applyTablesToMarkdown(content, [
    { headers: ["A"], rows: [["1"]] },
    { headers: ["B"], rows: [["2"]] },
    { headers: ["Nova"], rows: [["3"]] },
  ]);
  assert.match(appended, /\| Nova \|\n\| --- \|\n\| 3 \|/);

  const intact = applyTablesToMarkdown(content, [{ headers: ["A"], rows: [["9"]] }]);
  assert.match(intact, /\| B \|\n\| --- \|\n\| 2 \|/);
});

test("drops trailing empty rows and columns from a snapshot", () => {
  const workbook = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([
    ["A", "B", "", ""],
    ["1", "2", "", ""],
    ["", "", "", ""],
  ]);
  XLSX.utils.book_append_sheet(workbook, sheet, "Tabela");
  const snapshot = XLSX.write(workbook, { type: "array", bookType: "xlsx" });
  assert.deepEqual(workbookBufferToTables(snapshot), [
    { headers: ["A", "B"], rows: [["1", "2"]] },
  ]);
});

test("leaves content unchanged when there are no tables to apply", () => {
  const content = "Somente texto.";
  assert.equal(applyTablesToMarkdown(content, []), content);
});
```

- [ ] **Step 2: Executar os testes e confirmar a falha**

Run: `node --test src/lib/canvasSpreadsheet.test.js`
Expected: FAIL com `workbookBufferToTables is not a function` e/ou `assert` de pipe.

- [ ] **Step 3: Fazer `parseMarkdownTableLines` respeitar `\|`**

Substituir o `parseRow` em `src/lib/utils.js` para dividir somente em pipes não escapados e converter `\|` em `|`:

```js
const parseRow = (row) => {
  const text = String(row || "")
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "");
  const cells = [];
  let current = "";
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === "\\" && text[i + 1] === "|") {
      current += "|";
      i += 1;
    } else if (text[i] === "|") {
      cells.push(current.trim());
      current = "";
    } else {
      current += text[i];
    }
  }
  cells.push(current.trim());
  return cells;
};
```

- [ ] **Step 4: Implementar `workbookBufferToTables` e `applyTablesToMarkdown`**

Em `src/lib/canvasSpreadsheet.js`:

1. `workbookBufferToTables(buffer)` lê com `XLSX.read(buffer, { type: "array" })` e, para cada `SheetNames` na ordem, usa `XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "", blankrows: true, raw: false })`. Normalizar todas as linhas para a largura da última coluna não vazia, remover linhas finais totalmente vazias e devolver `{ headers, rows }` (a primeira linha é o cabeçalho). Uma aba sem nenhuma célula gera `{ headers: [], rows: [] }`.
2. `applyTablesToMarkdown(content = "", tables = [])` retorna `content` inalterado quando `tables` está vazio. Localizar os blocos com um scanner próprio sobre `content.split("\n")`: alternar estado dentro de cercas ` ``` ` e considerar início de tabela a linha que contém `|` seguida por `/^\|?[\s:-]+\|[\s|:-]+$/`; consumir as linhas seguintes enquanto contiverem `|` e não casarem `/^[-*_]{3,}$/`.
3. Para o bloco de índice `i`, quando `tables[i]` tiver cabeçalho, recalcular com `tableToMarkdown` usando os alinhamentos originais (`parseMarkdownTableLines(blockLines)`) e manter o texto original da célula quando `stripInlineMarkdown(originalCell) === stripInlineMarkdown(newValue)`. Linhas/colunas novas usam o valor da planilha; um bloco sem tabela correspondente fica como está.
4. Tabelas além da quantidade de blocos são acrescentadas ao final, separadas por uma linha em branco. Reconstruir o conteúdo preservando todas as linhas fora dos blocos.

- [ ] **Step 5: Executar os testes e confirmar o sucesso**

Run: `node --test src/lib/canvasSpreadsheet.test.js`
Expected: todos os testes PASS.

- [ ] **Step 6: Rodar a suíte completa**

Run: `npm test`
Expected: 19 testes PASS (12 existentes + 7 novos).

---

### Task 2: Viewer XLSX editável com snapshot

**Files:**
- Modify: `src/components/extend/xlsx-viewer.tsx`
  - `XlsxViewerPreview` (linha ~1297)
  - `XlsxViewerContent` (linha ~1334)
  - `XlsxWorkbookLoadedViewer` (linha ~1553)
  - `XlsxWorkbookSurface` (linha ~1180)

**Interfaces:**
- Produces: `XlsxViewerPreview` aceita `readOnly?: boolean` (padrão `true`) e `onWorkbookChange?: (snapshot: Uint8Array) => void`.
- Consumes: `useXlsxViewerController` já instalado; `controller.revision` e `controller.getXlsxBytes(): Promise<Uint8Array | null>` (o controlador React não expõe `exportSnapshot`; esse método pertence ao workbook vanilla).
- Consumes: nada da Task 1 (esta task só entrega o snapshot bruto).

- [ ] **Step 1: Propagar `readOnly` até o `XlsxViewer`**

Adicionar `readOnly = true` em `XlsxWorkbookSurface` e trocar o prop fixo `<XlsxViewer ... readOnly ...>` por `readOnly={readOnly}`. Em `XlsxWorkbookLoadedViewer`, usar `readOnly` dentro do objeto memoizado de `useXlsxViewerController` (dependências `[fileName, workbookBuffer, readOnly]`) e repassá-lo a `XlsxWorkbookSurface`. Em `XlsxViewerPreview` e `XlsxViewerContent`, declarar o parâmetro e repassar; o padrão continua `true` para não alterar o Preview atual.

- [ ] **Step 2: Emitir o snapshot após edição**

Ainda em `XlsxWorkbookLoadedViewer`, manter `onWorkbookChange` em um `React.useRef` atualizado a cada render. Criar `committedRevisionRef` iniciado com `controller.revision` e uma função assíncrona `flushWorkbookChange`:

```tsx
const flushWorkbookChange = React.useCallback(async () => {
  if (readOnly || !onWorkbookChangeRef.current) return
  const pendingRevision = controller.revision
  if (pendingRevision === committedRevisionRef.current) return
  committedRevisionRef.current = pendingRevision
  try {
    const bytes = await controller.getXlsxBytes()
    if (bytes) onWorkbookChangeRef.current(bytes)
  } catch {
    // Mantém a sessão; a próxima edição tenta novamente.
  }
}, [controller, readOnly])
```

Disparar um `setTimeout` de 350 ms sempre que `controller.revision` mudar e a revisão ainda não tiver sido salva; limpar o timer no cleanup. Adicionar um efeito separado cujo cleanup (dependência `[flushWorkbookChange]`) chame `void flushWorkbookChange()`, garantindo o salvamento ao fechar/trocar de aba. Não emitir nada em modo `readOnly` nem na revisão inicial.

- [ ] **Step 3: Verificar compilação**

Run: `npm run build`
Expected: build concluído sem erro de tipo/import (o Vite remove os tipos, mas o arquivo precisa continuar sintaticamente válido).

---

### Task 3: Integração no Canvas e seletor Planilha/Markdown

**Files:**
- Modify: `src/components/CanvasSpreadsheetView.jsx`
- Modify: `src/components/CanvasDocumentView.jsx`
- Modify: `src/App.jsx` (perto de `isPureTextCanvas`, linha ~1324; barra do Canvas, linha ~1746; contêiner, linha ~1860)

**Interfaces:**
- Consumes: `workbookBufferToTables(buffer)` e `applyTablesToMarkdown(content, tables)` da Task 1.
- Consumes: `XlsxViewerPreview` com `readOnly` e `onWorkbookChange` da Task 2.
- Produces: `CanvasSpreadsheetView({ content, title, editable = false, onContentChange })`.
- Produces: `CanvasDocumentView` aceita `isSpreadsheetCanvas: boolean` e `spreadsheetEditable: boolean` (substituindo `isSpreadsheetPreview`).
- Produces: estado `canvasEditorView` em `App.jsx` com valores `"sheet" | "markdown"` e padrão `"sheet"`.

- [ ] **Step 1: Tornar `CanvasSpreadsheetView` editável e com proteção contra remontagem**

No componente:

1. Trocar o `useMemo` do workbook por estado inicializado por um efeito que executa uma vez e recalcula quando `content` mudar, ignorando o eco do próprio conteúdo salvo (`lastEmittedRef`). Manter `contentRef` sempre atualizado para encadear salvamentos rápidos.
2. Revogar a URL de blob no cleanup do efeito do workbook, como hoje.
3. Criar `handleWorkbookChange(buffer)`: ignorar quando `!editable` ou sem `onContentChange`; converter com `workbookBufferToTables`, aplicar com `applyTablesToMarkdown(contentRef.current, tables)`, retornar se o resultado for igual, atualizar `contentRef`/`lastEmittedRef` e chamar `onContentChange(next)`.
4. Renderizar `XlsxViewerPreview` com `key={editable ? "editable" : "preview"}`, `readOnly={!editable}` e `onWorkbookChange={editable ? handleWorkbookChange : undefined}`, mantendo `showUpload={false}`, `showDownload` e o tema atuais.

- [ ] **Step 2: Repassar o modo planilha e a editabilidade em `CanvasDocumentView`**

Substituir `isSpreadsheetPreview` por `isSpreadsheetCanvas`; quando verdadeiro, renderizar o `CanvasSpreadsheetView` com `key={spreadsheetEditable ? "editor" : "preview"}`, `editable={spreadsheetEditable}` e `onContentChange={(content) => onUpdateCanvasData({ content })}`. A `key` garante que, ao voltar de Editor para Preview, uma instância nova leia o conteúdo já salvo no flush de desmontagem, em vez de reaproveitar o workbook antigo. Manter imagem, Editor Markdown e documentos sem tabela no fluxo atual.

- [ ] **Step 3: Derivar os modos e adicionar o seletor em `App.jsx`**

Adicionar `const [canvasEditorView, setCanvasEditorView] = useState("sheet");` junto aos demais estados do Canvas. Substituir o memo `isSpreadsheetPreview` por:

```js
const hasSpreadsheetTables = useMemo(
  () =>
    activeChat?.canvasData?.mode !== "image" &&
    hasCanvasTables(activeChat?.canvasData?.content || ""),
  [activeChat?.canvasData?.mode, activeChat?.canvasData?.content]
);
const spreadsheetEditable = canvasTab === "editor" && canvasEditorView === "sheet";
const isSpreadsheetCanvas =
  hasSpreadsheetTables && (canvasTab === "preview" || spreadsheetEditable);
```

No cabeçalho do Canvas, depois do seletor Preview/Editor, quando `canvasTab === "editor" && hasSpreadsheetTables`, renderizar um segundo segmento **Planilha | Markdown** que chama `setCanvasEditorView("sheet")`/`("markdown")`, com o mesmo estilo visual do segmento existente. Passar `isSpreadsheetCanvas` e `spreadsheetEditable` para `CanvasDocumentView`; usar `isSpreadsheetCanvas` na condição do contêiner de tela cheia.

- [ ] **Step 4: Rodar testes e build**

Run: `npm test`
Run: `npm run build`
Expected: testes PASS e build concluído.

---

### Task 4: Verificação no navegador e registro

**Files:**
- Modify: `.superpowers/sdd/2026-12-15-canvas-xlsx-viewer/progress.md`

**Interfaces:**
- Consumes: toda a implementação das Tasks 1–3.
- Produces: evidência de edição, persistência e ausência de regressões.

- [ ] **Step 1: Preparar uma sessão de teste sem perder dados do usuário**

Salvar o valor atual de `espaco_branco_chats_v2` e restaurá-lo ao final. Usar o servidor de desenvolvimento existente (`npm run dev -- --host 127.0.0.1`) e um documento de teste com texto antes/depois e duas tabelas:

```md
Texto preservado no Editor.

| Metric | Q1 | Q2 |
| --- | ---: | ---: |
| Revenue | 128000 | 151000 |
| Cost | 47000 | 52000 |

Texto entre tabelas.

| Região | Receita |
| --- | ---: |
| Sul | 45000 |
```

- [ ] **Step 2: Editar células no Editor**

Abrir o Canvas, clicar em **Editor** e confirmar que a grade editável abre. Editar `B2` para `999999`, confirmar com Enter e verificar que a célula mantém o valor. Clicar em **Preview** imediatamente e confirmar que `999999` aparece na planilha do Preview. Voltar ao Editor → **Markdown** e confirmar que a linha ficou `| Revenue | 999999 | 151000 |` e que os textos externos continuam presentes.

- [ ] **Step 3: Verificar preservação e limites**

1. Editar apenas uma célula de uma tabela e confirmar que a outra tabela permanece intacta.
2. Editar uma célula com `A|B` e confirmar que Preview/Markdown não deslocam colunas.
3. Editar um cabeçalho e confirmar que o texto externo e o alinhamento das demais colunas permanecem.
4. Repetir Preview ↔ Editor algumas vezes: sem remontagem visível a cada célula, sem erros no console e sem crescimento de URLs de blob.
5. Testar viewport estreita: rolagem interna na grade, seletor Planilha/Markdown acessível, sem overflow da página.
6. Reabrir o documento (reload) e confirmar que a edição persiste.

- [ ] **Step 4: Restaurar os dados e registrar**

Restaurar `espaco_branco_chats_v2`, parar o servidor de teste se ele foi iniciado só para a verificação e atualizar `.superpowers/sdd/2026-12-15-canvas-xlsx-viewer/progress.md` com: arquivos alterados, comandos e resultados reais, comportamento visual observado, limitações (estilos/fórmulas não vão para o Markdown) e o seletor Planilha/Markdown.

- [ ] **Step 5: Evidência final**

Run:

```powershell
npm test
npm run build
npm audit
```

Expected: testes PASS, build concluído e `found 0 vulnerabilities`.
