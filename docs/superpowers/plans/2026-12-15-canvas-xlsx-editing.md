# Canvas XLSX Editing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Allow editing the XLSX spreadsheet cells in the Canvas **Editor** button and save the changes back to the Markdown of the tables, keeping Preview, export and external text consistent.

**Architecture:** The official viewer gains an editable mode (`readOnly: false`) and emits a workbook snapshot after each confirmed edit. A pure utility converts the snapshot into tables and rewrites only the table blocks of the Markdown, preserving text outside the tables, alignment and the inline Markdown of untouched cells. The Editor switches between grid (default) and Markdown through a secondary selector.

**Tech Stack:** React 18, JavaScript/JSX, Vite 6, Tailwind CSS 4, `@extend-ai/react-xlsx` 0.24.4, SheetJS 0.20.3, native `node:test` tests.

**Spec:** `docs/superpowers/specs/2026-12-15-canvas-xlsx-editing-design.md`

## Global Constraints

- Change only Canvas documents that contain tables; `DataTableBlockView` and the chat tables do not change.
- `canvasData.content` (Markdown) remains the only persisted source; no new field or format is created.
- Preview stays read-only; editing exists only in the Editor tab and in the Spreadsheet view.
- Text outside the tables, the order of the tables and column alignment are preserved.
- The project is not a Git repository; do not initialize Git or create commits.
- Do not add dependencies or a test framework; use `node:test`/`node:assert/strict` and the packages already installed.
- Cells with `=`, `+`, `-`, `@` remain literal text, never formulas.

## Review Focus

- Edit a cell and switch to Preview before the debounce: the value must appear anyway; covered by the browser check in Task 4.
- Cell containing `|`: it must not shift columns after saving and reopening; covered by `round-trips pipes through markdown` in Task 1.
- Untouched cell with `**bold**`, link or code: the formatting must remain; covered by `preserves inline markdown of untouched cells` in Task 1.
- Text before/after and second table: nothing may be duplicated, deleted or reordered; covered by `replaces only the matching table blocks` in Task 1.
- Typing in a cell or resizing columns: the viewer must not remount or lose focus on every save; covered by the browser check in Task 4.

---

### Task 1: Markdown ↔ XLSX snapshot round trip

**Files:**
- Modify: `src/lib/utils.js` (`parseMarkdownTableLines`, lines 433–456)
- Modify: `src/lib/canvasSpreadsheet.js`
- Modify: `src/lib/canvasSpreadsheet.test.js`

**Interfaces:**
- Consumes: `parseMarkdownTableLines(lines)`, `tableToMarkdown(headers, rows, alignments)`, `stripInlineMarkdown(value)` from `src/lib/utils.js`.
- Produces: `workbookBufferToTables(buffer: ArrayBuffer | Uint8Array): Array<{ headers: string[], rows: string[][] }>`.
- Produces: `applyTablesToMarkdown(content: string, tables: Array<{ headers: string[], rows: string[][] }>): string`.
- Keeps: `createCanvasWorkbook(content, title)` and `hasCanvasTables(content)`.

- [ ] **Step 1: Write the tests that must fail**

Append to `src/lib/canvasSpreadsheet.test.js` (also importing `parseMarkdownTableLines` and `tableToMarkdown` from `./utils.js`, and `applyTablesToMarkdown`, `workbookBufferToTables` from the module under test):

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

- [ ] **Step 2: Run the tests and confirm the failure**

Run: `node --test src/lib/canvasSpreadsheet.test.js`
Expected: FAIL with `workbookBufferToTables is not a function` and/or a pipe assertion.

- [ ] **Step 3: Make `parseMarkdownTableLines` respect `\|`**

Replace `parseRow` in `src/lib/utils.js` so it splits only on unescaped pipes and converts `\|` to `|`:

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

- [ ] **Step 4: Implement `workbookBufferToTables` and `applyTablesToMarkdown`**

In `src/lib/canvasSpreadsheet.js`:

1. `workbookBufferToTables(buffer)` reads with `XLSX.read(buffer, { type: "array" })` and, for each entry of `SheetNames` in order, uses `XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "", blankrows: true, raw: false })`. Normalize all rows to the width of the last non-empty column, remove trailing completely empty rows and return `{ headers, rows }` (the first row is the header). A sheet with no cells at all yields `{ headers: [], rows: [] }`.
2. `applyTablesToMarkdown(content = "", tables = [])` returns `content` unchanged when `tables` is empty. Locate the blocks with its own scanner over `content.split("\n")`: toggle state inside ` ``` ` fences and treat as the start of a table a line that contains `|` followed by `/^\|?[\s:-]+\|[\s|:-]+$/`; consume the following lines while they contain `|` and do not match `/^[-*_]{3,}$/`.
3. For block index `i`, when `tables[i]` has a header, recompute it with `tableToMarkdown` using the original alignments (`parseMarkdownTableLines(blockLines)`) and keep the original cell text when `stripInlineMarkdown(originalCell) === stripInlineMarkdown(newValue)`. New rows/columns use the spreadsheet value; a block with no matching table stays as is.
4. Tables beyond the number of blocks are appended at the end, separated by a blank line. Rebuild the content preserving all lines outside the blocks.

- [ ] **Step 5: Run the tests and confirm success**

Run: `node --test src/lib/canvasSpreadsheet.test.js`
Expected: all tests PASS.

- [ ] **Step 6: Run the full suite**

Run: `npm test`
Expected: 19 tests PASS (12 existing + 7 new).

---

### Task 2: Editable XLSX viewer with snapshot

**Files:**
- Modify: `src/components/extend/xlsx-viewer.tsx`
  - `XlsxViewerPreview` (line ~1297)
  - `XlsxViewerContent` (line ~1334)
  - `XlsxWorkbookLoadedViewer` (line ~1553)
  - `XlsxWorkbookSurface` (line ~1180)

**Interfaces:**
- Produces: `XlsxViewerPreview` accepts `readOnly?: boolean` (default `true`) and `onWorkbookChange?: (snapshot: Uint8Array) => void`.
- Consumes: `useXlsxViewerController` already installed; `controller.revision` and `controller.getXlsxBytes(): Promise<Uint8Array | null>` (the React controller does not expose `exportSnapshot`; that method belongs to the vanilla workbook).
- Consumes: nothing from Task 1 (this task only delivers the raw snapshot).

- [ ] **Step 1: Propagate `readOnly` to `XlsxViewer`**

Add `readOnly = true` in `XlsxWorkbookSurface` and replace the fixed prop `<XlsxViewer ... readOnly ...>` with `readOnly={readOnly}`. In `XlsxWorkbookLoadedViewer`, use `readOnly` inside the memoized object of `useXlsxViewerController` (dependencies `[fileName, workbookBuffer, readOnly]`) and pass it to `XlsxWorkbookSurface`. In `XlsxViewerPreview` and `XlsxViewerContent`, declare the parameter and pass it on; the default stays `true` so the current Preview does not change.

- [ ] **Step 2: Emit the snapshot after an edit**

Still in `XlsxWorkbookLoadedViewer`, keep `onWorkbookChange` in a `React.useRef` updated on every render. Create `committedRevisionRef` initialized with `controller.revision` and an async function `flushWorkbookChange`:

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
    // Keeps the session; the next edit tries again.
  }
}, [controller, readOnly])
```

Trigger a `setTimeout` of 350 ms whenever `controller.revision` changes and the revision has not been saved yet; clear the timer in the cleanup. Add a separate effect whose cleanup (dependency `[flushWorkbookChange]`) calls `void flushWorkbookChange()`, guaranteeing the save when closing/switching tabs. Do not emit anything in `readOnly` mode or on the initial revision.

- [ ] **Step 3: Check compilation**

Run: `npm run build`
Expected: build completes without type/import errors (Vite removes the types, but the file must remain syntactically valid).

---

### Task 3: Canvas integration and Spreadsheet/Markdown selector

**Files:**
- Modify: `src/components/CanvasSpreadsheetView.jsx`
- Modify: `src/components/CanvasDocumentView.jsx`
- Modify: `src/App.jsx` (near `isPureTextCanvas`, line ~1324; Canvas bar, line ~1746; container, line ~1860)

**Interfaces:**
- Consumes: `workbookBufferToTables(buffer)` and `applyTablesToMarkdown(content, tables)` from Task 1.
- Consumes: `XlsxViewerPreview` with `readOnly` and `onWorkbookChange` from Task 2.
- Produces: `CanvasSpreadsheetView({ content, title, editable = false, onContentChange })`.
- Produces: `CanvasDocumentView` accepts `isSpreadsheetCanvas: boolean` and `spreadsheetEditable: boolean` (replacing `isSpreadsheetPreview`).
- Produces: state `canvasEditorView` in `App.jsx` with values `"sheet" | "markdown"` and default `"sheet"`.

- [ ] **Step 1: Make `CanvasSpreadsheetView` editable and protected against remounting**

In the component:

1. Replace the workbook `useMemo` with state initialized by an effect that runs once and recalculates when `content` changes, ignoring the echo of its own saved content (`lastEmittedRef`). Keep `contentRef` always updated to chain fast saves.
2. Revoke the blob URL in the cleanup of the workbook effect, as today.
3. Create `handleWorkbookChange(buffer)`: ignore when `!editable` or without `onContentChange`; convert with `workbookBufferToTables`, apply with `applyTablesToMarkdown(contentRef.current, tables)`, return if the result is equal, update `contentRef`/`lastEmittedRef` and call `onContentChange(next)`.
4. Render `XlsxViewerPreview` with `key={editable ? "editable" : "preview"}`, `readOnly={!editable}` and `onWorkbookChange={editable ? handleWorkbookChange : undefined}`, keeping the current `showUpload={false}`, `showDownload` and theme.

- [ ] **Step 2: Pass the spreadsheet mode and editability through `CanvasDocumentView`**

Replace `isSpreadsheetPreview` with `isSpreadsheetCanvas`; when true, render `CanvasSpreadsheetView` with `key={spreadsheetEditable ? "editor" : "preview"}`, `editable={spreadsheetEditable}` and `onContentChange={(content) => onUpdateCanvasData({ content })}`. The `key` ensures that, when going from Editor back to Preview, a new instance reads the content already saved in the unmount flush, instead of reusing the old workbook. Keep images, the Markdown Editor and documents without tables in the current flow.

- [ ] **Step 3: Derive the modes and add the selector in `App.jsx`**

Add `const [canvasEditorView, setCanvasEditorView] = useState("sheet");` next to the other Canvas states. Replace the `isSpreadsheetPreview` memo with:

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

In the Canvas header, after the Preview/Editor selector, when `canvasTab === "editor" && hasSpreadsheetTables`, render a second segment **Spreadsheet | Markdown** that calls `setCanvasEditorView("sheet")`/`("markdown")`, with the same visual style as the existing segment. Pass `isSpreadsheetCanvas` and `spreadsheetEditable` to `CanvasDocumentView`; use `isSpreadsheetCanvas` in the condition of the full-screen container.

- [ ] **Step 4: Run tests and build**

Run: `npm test`
Run: `npm run build`
Expected: tests PASS and build completes.

---

### Task 4: Browser verification and logging

**Files:**
- Modify: `.superpowers/sdd/2026-12-15-canvas-xlsx-viewer/progress.md`

**Interfaces:**
- Consumes: the full implementation of Tasks 1–3.
- Produces: evidence of editing, persistence and absence of regressions.

- [ ] **Step 1: Prepare a test session without losing user data**

Save the current value of `espaco_branco_chats_v2` and restore it at the end. Use the existing development server (`npm run dev -- --host 127.0.0.1`) and a test document with text before/after and two tables:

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

- [ ] **Step 2: Edit cells in the Editor**

Open the Canvas, click **Editor** and confirm that the editable grid opens. Edit `B2` to `999999`, confirm with Enter and verify that the cell keeps the value. Click **Preview** immediately and confirm that `999999` appears in the Preview spreadsheet. Go back to Editor → **Markdown** and confirm that the line became `| Revenue | 999999 | 151000 |` and that the external texts are still present.

- [ ] **Step 3: Verify preservation and limits**

1. Edit only one cell of a table and confirm that the other table stays intact.
2. Edit a cell with `A|B` and confirm that Preview/Markdown do not shift columns.
3. Edit a header and confirm that the external text and the alignment of the other columns remain.
4. Repeat Preview ↔ Editor a few times: no visible remount on every cell, no errors in the console and no growth of blob URLs.
5. Test a narrow viewport: internal scrolling in the grid, Spreadsheet/Markdown selector accessible, no page overflow.
6. Reload the document and confirm that the edit persists.

- [ ] **Step 4: Restore the data and log**

Restore `espaco_branco_chats_v2`, stop the test server if it was started only for the verification, and update `.superpowers/sdd/2026-12-15-canvas-xlsx-viewer/progress.md` with: changed files, commands and real results, observed visual behavior, limitations (styles/formulas do not go to the Markdown) and the Spreadsheet/Markdown selector.

- [ ] **Step 5: Final evidence**

Run:

```powershell
npm test
npm run build
npm audit
```

Expected: tests PASS, build completes and `found 0 vulnerabilities`.
