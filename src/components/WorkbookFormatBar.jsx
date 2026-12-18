import { useState } from "react";
import { t } from "../i18n";
import {
  alignmentStyle,
  borderStyle,
  clearFormatStyle,
  columnWidthPx,
  fillStyle,
  fontStyle,
  rangesForSelection,
  selectedColumn,
} from "../lib/canvasWorkbookFormat";

const BUTTON =
  "rounded-md px-2 py-1 text-sm text-neutral-700 hover:bg-neutral-100 disabled:opacity-40 disabled:hover:bg-transparent";

/**
 * Formatting bar for an editable spreadsheet in the Canvas. Rendered inside the viewer's toolbar,
 * so it reads the selection and changes cells through the viewer controller. Each change is one
 * undo step, and the viewer saves the edited workbook as usual.
 */
export default function WorkbookFormatBar({ controller }) {
  const [widthInput, setWidthInput] = useState("");
  const state = {
    selection: controller.selection,
    selectionRanges: controller.selectionRanges,
    activeCell: controller.activeCell,
  };
  const ranges = rangesForSelection(state);
  const column = selectedColumn(state);
  const hasSelection = ranges.length > 0;
  const isSingleCell =
    ranges.length === 1 &&
    ranges[0].start.row === ranges[0].end.row &&
    ranges[0].start.col === ranges[0].end.col;

  const apply = (style) => {
    if (!style || !hasSelection) return;
    controller.setRangeStyle(ranges, style);
  };

  const commitWidth = () => {
    const px = columnWidthPx(widthInput);
    if (px === null || column === null) return;
    controller.resizeColumn(column, px);
    setWidthInput("");
  };

  return (
    <div className="flex flex-wrap items-center gap-1" role="toolbar" aria-label={t("workbook.format.toolbar")}>
      <button type="button" className={BUTTON} disabled={!controller.canUndo} onClick={() => controller.undo()} title={t("workbook.format.undo")}>
        ↶
      </button>
      <button type="button" className={BUTTON} disabled={!controller.canRedo} onClick={() => controller.redo()} title={t("workbook.format.redo")}>
        ↷
      </button>
      <span className="mx-1 h-5 w-px bg-neutral-200" aria-hidden="true" />
      <button type="button" className={`${BUTTON} font-bold`} disabled={!hasSelection} onClick={() => apply(fontStyle({ bold: true }))} title={t("workbook.format.bold")}>
        B
      </button>
      <button type="button" className={`${BUTTON} italic`} disabled={!hasSelection} onClick={() => apply(fontStyle({ italic: true }))} title={t("workbook.format.italic")}>
        I
      </button>
      <label className="flex items-center gap-1 px-1 text-sm text-neutral-700" title={t("workbook.format.textColor")}>
        <span aria-hidden="true">A</span>
        <input
          type="color"
          aria-label={t("workbook.format.textColor")}
          disabled={!hasSelection}
          defaultValue="#000000"
          className="h-6 w-7 cursor-pointer rounded border border-neutral-200 bg-white p-0 disabled:cursor-default"
          onChange={(event) => apply(fontStyle({ color: event.target.value }))}
        />
      </label>
      <label className="flex items-center gap-1 px-1 text-sm text-neutral-700" title={t("workbook.format.fillColor")}>
        <span aria-hidden="true">▮</span>
        <input
          type="color"
          aria-label={t("workbook.format.fillColor")}
          disabled={!hasSelection}
          defaultValue="#ffffff"
          className="h-6 w-7 cursor-pointer rounded border border-neutral-200 bg-white p-0 disabled:cursor-default"
          onChange={(event) => apply(fillStyle(event.target.value))}
        />
      </label>
      <span className="mx-1 h-5 w-px bg-neutral-200" aria-hidden="true" />
      <button type="button" className={BUTTON} disabled={!hasSelection} onClick={() => apply(alignmentStyle("left"))} title={t("workbook.format.alignLeft")}>
        ⇤
      </button>
      <button type="button" className={BUTTON} disabled={!hasSelection} onClick={() => apply(alignmentStyle("center"))} title={t("workbook.format.alignCenter")}>
        ↔
      </button>
      <button type="button" className={BUTTON} disabled={!hasSelection} onClick={() => apply(alignmentStyle("right"))} title={t("workbook.format.alignRight")}>
        ⇥
      </button>
      <span className="mx-1 h-5 w-px bg-neutral-200" aria-hidden="true" />
      <button type="button" className={BUTTON} disabled={!hasSelection} onClick={() => apply(borderStyle("all"))} title={t("workbook.format.borderAll")}>
        ▦
      </button>
      <button type="button" className={BUTTON} disabled={!hasSelection} onClick={() => apply(borderStyle("none"))} title={t("workbook.format.borderNone")}>
        ▢
      </button>
      <button type="button" className={BUTTON} disabled={!hasSelection} onClick={() => apply(clearFormatStyle())} title={t("workbook.format.clear")}>
        ✕
      </button>
      <span className="mx-1 h-5 w-px bg-neutral-200" aria-hidden="true" />
      <button type="button" className={BUTTON} disabled={!hasSelection || isSingleCell} onClick={() => controller.mergeSelection("cells")} title={t("workbook.format.merge")}>
        ⊞
      </button>
      <button type="button" className={BUTTON} disabled={!hasSelection} onClick={() => controller.unmergeSelection()} title={t("workbook.format.unmerge")}>
        ⊟
      </button>
      <span className="mx-1 h-5 w-px bg-neutral-200" aria-hidden="true" />
      <label className="flex items-center gap-1 text-sm text-neutral-700">
        <span>{t("workbook.format.columnWidth")}</span>
        <input
          type="number"
          min="16"
          max="1000"
          inputMode="numeric"
          value={widthInput}
          disabled={column === null}
          placeholder="px"
          aria-label={t("workbook.format.columnWidth")}
          onChange={(event) => setWidthInput(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") commitWidth();
          }}
          onBlur={commitWidth}
          className="w-16 rounded border border-neutral-200 bg-white px-1 py-0.5 text-sm disabled:opacity-40"
        />
      </label>
    </div>
  );
}
