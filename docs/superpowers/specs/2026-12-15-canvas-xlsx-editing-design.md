# Cell editing in Canvas

Date: 2026-12-15
Status: awaiting approval

## Intent

With the Canvas in spreadsheet mode, clicking **Editor** should open the same XLSX grid in editable mode, to change cells directly. The changes must go back into the document, so that the Preview, export and the Markdown stay consistent.

## Main decision

The edits update the **Markdown of the tables** (the user's choice), not a parallel XLSX file. The text outside the tables is preserved; the Preview stays read-only.

## Behavior

- **Preview**: XLSX grid, read-only, as today.
- **Editor with tables**: editable XLSX grid (double-click or typing in the cell, Enter confirms, Esc cancels).
- **Saving**: automatic, about 350 ms after the last confirmed change and when the editor is closed or switched. There is no "Save" button.
- **Editor without tables**: remains the current Markdown editor.
- **Switching Editor → Spreadsheet/Markdown**: in the document Editor with a table, a secondary **Spreadsheet | Markdown** selector (default Spreadsheet) keeps the text outside the tables editable. Without it, the text would be inaccessible.
- **Single tab** remains visible; several tables remain in tabs in Markdown order.

## What goes back into the Markdown

- Cell values and headers, in tab order.
- Alignment of the existing columns.
- Inline Markdown (bold, link, code) of **unchanged** cells is kept; only cells actually edited become plain text.
- Empty cells, special characters and `|` are escaped/unescaped correctly.

## Out of scope / recorded limitations

- Excel styles, colors, formulas and number formatting are not persisted in the Markdown; the cell stores the displayed value.
- Creating/deleting tabs does not rewrite the document structure. Extra tabs become new tables at the end; tables without a matching tab remain intact.
- Rows/columns that are completely empty at the edges are discarded to avoid noisy Markdown.
- Text and table keep coming from the same `canvasData.content`; no new persisted format is created.

## Proposed implementation

1. `src/lib/canvasSpreadsheet.js`
   - `workbookBufferToTables(buffer)`: reads the XLSX snapshot and returns `[{ headers, rows }]`.
   - `applyTablesToMarkdown(content, tables)`: locates the table blocks in the raw Markdown (ignoring code fences), replaces each block while preserving the rest of the text, the alignment and the inline Markdown of unchanged cells; appends new tables at the end when there are more tabs than tables.
   - Adjust `parseMarkdownTableLines` in `src/lib/utils.js` to split only on unescaped `|` and unescape `\|`, guaranteeing a round trip for cells with a pipe.
2. `src/components/extend/xlsx-viewer.tsx`
   - Propagate `readOnly` and `onWorkbookChange` through `XlsxViewerPreview` → `XlsxViewerContent` → `XlsxWorkbookLoadedViewer` → `XlsxWorkbookSurface`.
   - The controller uses `readOnly: false` when editable and exports the snapshot after editing (debounce + flush on unmount).
   - No change to the look or the grid features.
3. `src/components/CanvasSpreadsheetView.jsx`
   - Accept `editable` and `onContentChange`.
   - Keep the local workbook during the editing session and ignore the echo of its own saved content, so the viewer is not remounted on every cell.
   - Apply the snapshot to the Markdown and emit only when the content really changes.
4. `src/App.jsx` and `src/components/CanvasDocumentView.jsx`
   - Derive the spreadsheet mode independently of the tab; `editable` only in Editor + Spreadsheet view.
   - `canvasEditorView` state (`sheet` | `markdown`) and a selector in the Canvas header.
   - Keep the container full-screen for Preview and Editor when there is a table.

## Tests

- Unit: snapshot → tables; cell replacement; preservation of text, alignment and bold; multiple tables; extra tabs; escaped pipe; document without a table.
- `npm test` and `npm run build`.
- Browser: edit a cell in the Editor, check the Preview, reopen the document and confirm persistence; switch Spreadsheet/Markdown; test on a narrow viewport; console with no errors.

## Acceptance criteria

1. With a table, the Editor button opens the editable grid.
2. An edited cell appears in the Preview after automatic saving.
3. Text outside the tables and inline Markdown of unedited cells remain.
4. The Spreadsheet/Markdown selector returns to the full Markdown.
5. The Preview stays read-only; documents without a table do not change.
6. Tests and the build pass.
