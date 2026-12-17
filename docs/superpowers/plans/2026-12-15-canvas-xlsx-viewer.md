# Canvas XLSX Viewer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show the Markdown tables in the Canvas Preview as full-screen XLSX spreadsheets, with grid, headers, row numbers, zoom, search and tabs, without changing the persisted Markdown.

**Architecture:** A pure utility converts the tables already extracted from the Markdown into an XLSX `ArrayBuffer`. A lazily loaded React component turns that buffer into a temporary URL for `extend-hq/xlsx-viewer`; the Canvas activates this component and swaps the editorial container for a flexible full-screen container only when there is a table in the Preview.

**Tech Stack:** React 18, JavaScript/JSX, Vite 5, Tailwind CSS 4, `@extend-ai/react-xlsx`, SheetJS 0.20.3, native `node:test` tests.

**Spec:** `docs/superpowers/specs/2026-12-15-canvas-xlsx-viewer-design.md`

## Global Constraints

- Apply only to the Canvas Preview; do not change `DataTableBlockView` or the chat tables.
- Do not edit cells directly and do not change the persisted format of `canvasData`.
- When there is text and a table, the Preview prioritizes the spreadsheet and all the text stays in the Editor tab.
- Each Markdown table becomes an XLSX tab; names must be valid, unique and at most 31 characters.
- Use SheetJS 0.20.3 from the official distribution, not the outdated `xlsx@0.18.5` from npm.
- The project is not a Git repository; do not initialize Git or create commits as part of this implementation.
- Do not add a test framework: use `node:test` and `node:assert/strict` from the Node 24 already installed.

## Review Focus

- Values starting with `=`, `+`, `-` or `@`: they must remain literal text, never active formulas; covered by `keeps formula-like cells as literal strings` in Task 1.
- Tables inside code blocks: they must not become spreadsheets; covered by `ignores markdown tables inside fenced code blocks` in Task 1.
- Long, duplicated or `[]:*?/\\` titles: they must generate valid and unique tab names; covered by `sanitizes and deduplicates sheet names` in Task 1.
- Empty cells, accents and XML characters such as `&` and `<`: they must survive the conversion; covered by `round-trips empty and special-character cells` in Task 1.
- Preview/Editor switching and mixed documents: no text may be erased and the Editor must recover the editorial layout; covered by the browser verification in Task 2, Steps 8–9.

---

### Task 1: Testable Markdown → XLSX conversion

**Files:**
- Create: `src/lib/canvasSpreadsheet.js`
- Create: `src/lib/canvasSpreadsheet.test.js`
- Modify: `package.json`
- Modify: `package-lock.json`

**Interfaces:**
- Consumes: `extractMarkdownTables(text)` and `stripInlineMarkdown(value)` from `src/lib/utils.js`.
- Produces: `hasCanvasTables(content: string): boolean`.
- Produces: `createCanvasWorkbook(content: string, title?: string): ArrayBuffer | null`; returns `null` when there is no table.

- [ ] **Step 1: Install the maintained SheetJS version**

Run:

```powershell
npm install xlsx@https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz
npm ls xlsx
```

Expected: `xlsx@0.20.3` installed and recorded in `package.json`/`package-lock.json`.

- [ ] **Step 2: Write the tests that must fail**

Create `src/lib/canvasSpreadsheet.test.js` with `node:test` and these checks:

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
  // Generate a table with **Receita**, an empty cell, "A & B <Q1>" and accents.
  // Read the ArrayBuffer with XLSX.read and compare headers and values via aoa_to_sheet.
});

test("keeps formula-like cells as literal strings", () => {
  // For =1+1, +1, -1 and @texto, confirm cell.t === "s" and cell.f === undefined.
});

test("sanitizes and deduplicates sheet names", () => {
  // With the title "Receita/2026", the first tab is "Receita-2026".
  // With the title "Tabela 2" and two tables, the final names must differ.
  // A long title must stay <= 31 characters even after the uniqueness suffix.
  // No name may contain []:*?/\.
});

test("creates one worksheet per markdown table", () => {
  // Two tables in the content produce SheetNames.length === 2 and preserve their order.
});
```

- [ ] **Step 3: Run the tests and confirm the failure**

Run: `node --test src/lib/canvasSpreadsheet.test.js`
Expected: FAIL with `Cannot find module './canvasSpreadsheet.js'`.

- [ ] **Step 4: Implement the minimal utility**

In `src/lib/canvasSpreadsheet.js`:

1. `hasCanvasTables(content)` returns `extractMarkdownTables(content).length > 0`.
2. `createCanvasWorkbook(content, title = "Planilha")` reuses the same extraction and returns `null` for an empty list.
3. For each table, create a matrix `[headers, ...rows]`, applying `stripInlineMarkdown` to each cell and keeping empty values as `""`.
4. Convert the matrix with `XLSX.utils.aoa_to_sheet`; strings must not be turned into formulas.
5. Sanitize the title by replacing `[]:*?/\\` with `-`, trimming the ends and limiting it to 31 characters. Use `Tabela 1` as the fallback and `Tabela 2`, `Tabela 3`... for the following tables, guaranteeing uniqueness after the character limit.
6. Generate with `XLSX.write(workbook, { type: "array", bookType: "xlsx" })` and return the `ArrayBuffer`.

- [ ] **Step 5: Run the tests and confirm success**

Run: `node --test src/lib/canvasSpreadsheet.test.js`
Expected: all tests PASS, with no formula warnings or round-trip failures.

- [ ] **Step 6: Add the test script**

Add `"test": "node --test src/lib/canvasSpreadsheet.test.js"` to `package.json`.

Run: `npm test`
Expected: the same set of tests PASS through the project script.

---

### Task 2: On-demand viewer and full-screen Canvas

**Files:**
- Create: `src/components/CanvasSpreadsheetView.jsx`
- Created by the CLI: `src/components/extend/xlsx-viewer.*` and any UI dependencies generated by the registry
- Modify: `src/components/CanvasDocumentView.jsx`
- Modify: `src/App.jsx`
- Modify: `vite.config.js`
- Modify: `package.json`
- Modify: `package-lock.json`
- Modify if generated by the CLI: `src/index.css`

**Interfaces:**
- Consumes: `hasCanvasTables(content)` and `createCanvasWorkbook(content, title)` from Task 1.
- Produces: `CanvasSpreadsheetView({ content: string, title: string }): ReactElement`, default export.
- Consumes: `CanvasDocumentView` now receives `isSpreadsheetPreview: boolean` in addition to the current props.
- Produces: `isSpreadsheetPreview = canvasTab === "preview" && mode !== "image" && hasCanvasTables(content)` in `App.jsx`.

- [ ] **Step 1: Install the component indicated by the user**

Run: `npx @21st-dev/cli add extend-hq/xlsx-viewer`

Expected: `XlsxViewerPreview` and its dependencies installed, without replacing unrelated existing files. If the CLI requires a credential or is unavailable, run the equivalent official route `npx shadcn@latest add @extend/xlsx-viewer`, keeping the same `XlsxViewerPreview` and all the features in the design. Record the fallback in the final result. If no route provides the complete component, stop and report the blocker; do not create a substitute HTML table nor switch to a basic viewer without search/tabs.

- [ ] **Step 2: Apply the Vite configuration the viewer requires**

In `vite.config.js`, keep the existing plugins and add:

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

If the generated code uses `@/`, configure the alias to `src` with `path.resolve`/`fileURLToPath`; keep the CLI's theme adaptations without deleting `@import "tailwindcss"`.

- [ ] **Step 3: Create `CanvasSpreadsheetView` with the URL lifecycle**

In the default component `CanvasSpreadsheetView({ content, title })`:

1. Compute the workbook with `useMemo(() => createCanvasWorkbook(content, title), [content, title])`.
2. In `useEffect`, create an XLSX `Blob` and `URL.createObjectURL`, update the URL state and revoke that same URL in the cleanup and when the content changes.
3. While the URL does not exist yet, show `Preparando planilha…`; if there is no workbook, do not render the viewer.
4. For the registry component, render `XlsxViewerPreview` with `src`, `fileName={`${title || "planilha"}.xlsx`}`, `showUpload={false}`, `showDownload`, a functional light theme and `className="h-full! min-h-0 w-full rounded-none border-0"`.
5. Ensure the first spreadsheet tab stays visible even with a single table; with several tables, the tabs follow the Markdown order.
6. Do not offer upload or cell editing; keep XLSX download, zoom, search and selection read-only.

- [ ] **Step 4: Load the spreadsheet only when needed**

In `CanvasDocumentView.jsx`, import `lazy` and `Suspense`, declare the lazy import of `./CanvasSpreadsheetView` outside the component and add the `isSpreadsheetPreview` prop.

When it is true, return only:

```jsx
<div className="h-full min-h-0 w-full">
  <Suspense fallback={<div className="grid h-full place-items-center text-sm text-neutral-400">Carregando planilha…</div>}>
    <CanvasSpreadsheetView content={canvasData?.content || ""} title={canvasData?.title || "Planilha"} />
  </Suspense>
</div>
```

Keep the image, the Editor and documents without a table in the current flow.

- [ ] **Step 5: Derive the spreadsheet mode in `App.jsx`**

Import `hasCanvasTables` and create, next to `isPureTextCanvas`:

```js
const isSpreadsheetPreview = useMemo(
  () =>
    canvasTab === "preview" &&
    activeChat?.canvasData?.mode !== "image" &&
    hasCanvasTables(activeChat?.canvasData?.content || ""),
  [canvasTab, activeChat?.canvasData?.mode, activeChat?.canvasData?.content]
);
```

Pass `isSpreadsheetPreview={isSpreadsheetPreview}` to `CanvasDocumentView`.

- [ ] **Step 6: Swap the editorial container only in spreadsheet mode**

In the container currently defined as `min-h-0 flex-1 overflow-y-auto px-4 py-8 sm:px-8 sm:py-12`:

- when `isSpreadsheetPreview` is false, keep all the current classes;
- when it is true, use `min-h-0 w-full flex-1 overflow-hidden p-0`, with no responsive padding and no external scrolling;
- keep the existing Preview/Editor bar and the floating chat.

Expected: the viewer fills the whole area between the Canvas bar and the bottom edge of the viewport; ordinary documents keep `max-w-[740px]` and editorial padding.

- [ ] **Step 7: Run tests and the production build**

Run:

```powershell
npm test
npm run build
```

Expected: tests PASS and the Vite build completes without errors in imports, aliases, workers or WASM.

- [ ] **Step 8: Check the real grid in the browser**

Start `npm run dev -- --host 127.0.0.1` and open the application in the browser. Use an isolated test session; if that is not possible, save the previous value of `espaco_branco_chats_v2` and restore it at the end, without deleting the user's conversations. Load a local conversation whose `canvasData.content` contains:

```md
Text preserved in the Editor.

| Metric | Q1 | Q2 | Q3 | Q4 |
| --- | ---: | ---: | ---: | ---: |
| Revenue | 128000 | 151000 | 169000 | 184000 |
| Cost | 47000 | 52000 | 61000 | 64000 |
| Gross profit | 81000 | 99000 | 108000 | 120000 |
```

Open the Canvas through the message's existing action. Expected: columns A–E visible, numbered rows, empty cells and gridlines beyond the data, zoom/search working, the spreadsheet tab visible, no 740 px limit and no external document scrollbar.

- [ ] **Step 9: Check preservation and responsiveness**

1. Switch to Editor: all the introductory text and the original Markdown must be intact; the editorial padding must return.
2. Return to the Preview: the spreadsheet must be recreated without error and without accumulating blob URLs after repeated switching.
3. Add a second table in the Editor: two tabs must appear in the correct order.
4. Remove all the tables: the normal editorial Preview must return.
5. Test desktop and narrow viewports: the grid must use internal scrolling, without overflowing the page or blocking the Preview/Editor.
6. Check the console: no WASM/worker, React or `URL.revokeObjectURL` errors.

---

### Task 3: Final verification and delivered scope

**Files:**
- Review: `src/lib/canvasSpreadsheet.js`
- Review: `src/lib/canvasSpreadsheet.test.js`
- Review: `src/components/CanvasSpreadsheetView.jsx`
- Review: `src/components/CanvasDocumentView.jsx`
- Review: `src/App.jsx`
- Review: `vite.config.js`
- Review: `package.json`

**Interfaces:**
- Consumes: the whole implementation of Tasks 1–2.
- Produces: final evidence of tests, build and visual behavior; no new API.

- [ ] **Step 1: Review the changed and generated files**

As the project has no Git, review the files listed in the plan directly and confirm that `DataTableBlockView`, the chat, persistence and Markdown export were not changed, that no configuration or API key was written, and that unrelated pre-existing files were not overwritten by the CLI.

- [ ] **Step 2: Run the full verification**

Run:

```powershell
npm test
npm run build
npm ls xlsx @extend-ai/react-xlsx
```

Expected: tests and build PASS; SheetJS `0.20.3`; the official viewer installed once in the tree.

- [ ] **Step 3: Record the result**

Report the changed files, the behavior verified in the browser, any registry fallback and any remaining limitation. Do not declare completion without the real command output and the visual inspection.
