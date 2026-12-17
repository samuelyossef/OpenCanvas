# Spreadsheets in Canvas with XLSX Viewer

Date: 2026-12-15
Status: approved by the user

## Intent

When the Canvas contains a table created by the application, show it as a spreadsheet similar to the reference provided: column headers A, B, C..., row numbers, empty cells, gridlines, zoom, search and spreadsheet tabs. The spreadsheet should fill the whole usable Canvas area, not the 740 px reading column used for documents.

## Scope

- Change only the Canvas Preview; tables shown in the chat stay unchanged.
- Detect Markdown tables in the current Canvas content.
- Convert the tables to an XLSX workbook in memory, without modifying the saved Markdown.
- Show each table as a tab of the workbook.
- Remove the 740 px limit and use all available width and height below the Preview/Editor bar when there is a spreadsheet.
- Keep all the original content in the Editor tab. When there is text and a table, the Preview prioritizes the spreadsheet and the text remains accessible in the Editor.
- Keep the existing data and the current generation and editing flows through the Canvas chat.
- Validate with tests for the conversion/detection, a production build and a visual check in the browser.

## Out of scope

- Direct cell editing: the component in use is a viewer; editing continues in the Markdown Editor.
- Changing the tables in the main chat.
- Persisting a separate XLSX file or changing the current conversation format.
- Unrequested new features, such as collaboration, formulas created in the interface or spreadsheet import through the Canvas.

## Constraints and current state

- The project uses Vite, React 18, JavaScript/JSX and Tailwind CSS 4.
- `CanvasDocumentView` limits the document to `max-w-[740px]` and uses `FormattedText` in the Preview.
- `FormattedText` already identifies Markdown tables and uses `DataTableBlockView`.
- `extractMarkdownTables` and `parseMarkdownTableLines` already provide headers, rows and alignments.
- The Canvas outer container in `App.jsx` has scrolling and document padding, which must be replaced only in spreadsheet mode.
- `extend-hq/xlsx-viewer` consumes an XLSX workbook; therefore the Markdown data must be converted before rendering.

## Approaches considered

### 1. Integrate `extend-hq/xlsx-viewer` — chosen

Install the component through the route indicated by the user (`npx @21st-dev/cli add extend-hq/xlsx-viewer`), adapt the result to the Vite project and convert the Markdown tables to XLSX in memory. It offers the grid and the spreadsheet features of the reference. The cost is adding dependencies and a conversion step.

### 2. Style `DataTableBlockView`

It would create only a similar look, with fewer dependencies, but it would not deliver the behavior and features of the requested viewer. That is why it was discarded.

## Decided implementation

- Add a spreadsheet-derived mode to the Preview, without introducing a new persisted format in `canvasData`.
- Isolate the Markdown → workbook conversion in a testable function.
- Create the workbook as an `ArrayBuffer`/temporary URL for the viewer and release any URL created when updating or unmounting.
- Keep the current behavior for a Canvas without tables, images and the Markdown Editor.
- Adjust the Canvas container to `h-full`, `w-full`, `min-h-0` and internal viewer scrolling in spreadsheet mode; remove external padding and scrolling only in that mode.
- Name the tabs from the title when possible and use unique, valid names for XLSX.
- If the 21st-dev command is not compatible with the project or is unavailable, use the equivalent official distribution of the component and record the adaptation, without silently replacing the viewer with a custom table.

## Acceptance criteria

1. A Markdown table in the Canvas appears as a spreadsheet grid, not as an editorial HTML table.
2. The grid shows column headers, row numbers, cells and gridlines, including beyond the filled data.
3. The spreadsheet fills the usable width and height of the Canvas on desktop and remains usable on smaller screens.
4. Documents without a table keep exactly the current editorial flow.
5. The original Markdown remains intact and editable in the Editor tab.
6. Several tables appear in separate tabs.
7. The conversion handles empty cells, special characters and inline Markdown content without compromising the data.
8. Tests and the production build pass, and the visual result is verified in the browser.
