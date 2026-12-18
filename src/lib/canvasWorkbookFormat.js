// Formatting for spreadsheets opened in the Canvas. The grid engine (@extend-ai/react-xlsx) keeps
// the styles when it saves .xlsx, so these helpers only build the style objects it applies.
// Pure functions: no React, no DOM. Used by the formatting bar and the tests.

const HEX_COLOR = /^#?([0-9a-fA-F]{6})$/;
const BORDER_COLOR = "BFBFBF";
const MIN_COLUMN_PX = 16;
const MAX_COLUMN_PX = 1000;

/** `#RRGGBB` or `RRGGBB` to the engine's color input. Returns null for anything else. */
export function colorInput(value) {
  const match = HEX_COLOR.exec(String(value ?? "").trim());
  if (!match) return null;
  return { colorType: "rgb", hex: match[1].toUpperCase() };
}

/** Font style: bold, italic and/or text color. Only the given keys are changed. */
export function fontStyle({ bold, italic, color } = {}) {
  const font = {};
  if (typeof bold === "boolean") font.bold = bold;
  if (typeof italic === "boolean") font.italic = italic;
  if (color !== undefined) {
    const parsed = colorInput(color);
    if (!parsed) return null;
    font.color = parsed;
  }
  return { font };
}

/** Solid background color. Returns null when the color is not valid. */
export function fillStyle(color) {
  const parsed = colorInput(color);
  if (!parsed) return null;
  return { fill: { fillType: "solid", color: parsed } };
}

/** Horizontal alignment: left, center, right, or general (default). */
export function alignmentStyle(horizontal) {
  if (!["left", "center", "right", "general"].includes(horizontal)) return null;
  return { alignment: { horizontal } };
}

const EDGES = ["left", "right", "top", "bottom"];

/** Thin grey borders on all four edges, or no borders. */
export function borderStyle(mode) {
  const edge =
    mode === "all"
      ? { style: "thin", color: { colorType: "rgb", hex: BORDER_COLOR } }
      : mode === "none"
        ? { style: "none" }
        : null;
  if (!edge) return null;
  const border = {};
  for (const side of EDGES) border[side] = { ...edge };
  return { border };
}

/** Removes the formatting this bar sets: bold, italic, fill, borders and alignment. */
export function clearFormatStyle() {
  return {
    font: { bold: false, italic: false },
    fill: { fillType: "none" },
    border: Object.fromEntries(EDGES.map((side) => [side, { style: "none" }])),
    alignment: { horizontal: "general" },
  };
}

/** Column width in pixels, rounded and kept within the limits. Returns null for invalid input. */
export function columnWidthPx(value) {
  const number = Math.round(Number(value));
  if (!Number.isFinite(number) || number < MIN_COLUMN_PX || number > MAX_COLUMN_PX) return null;
  return number;
}

function cellRange(cell) {
  if (!cell || typeof cell.row !== "number" || typeof cell.col !== "number") return null;
  return { start: { row: cell.row, col: cell.col }, end: { row: cell.row, col: cell.col } };
}

/**
 * Ranges the formatting applies to, from the viewer state. Prefers the full selection (one or more
 * ranges), then the single selected range, then the active cell. Returns [] when nothing is selected.
 */
export function rangesForSelection({ selectionRanges, selection, activeCell } = {}) {
  if (Array.isArray(selectionRanges) && selectionRanges.length > 0) return [...selectionRanges];
  if (selection?.start && selection?.end) return [selection];
  const single = cellRange(activeCell);
  return single ? [single] : [];
}

/** Column index of the first selected cell, used by the column width control. */
export function selectedColumn({ selection, activeCell } = {}) {
  if (typeof selection?.start?.col === "number") return selection.start.col;
  if (typeof activeCell?.col === "number") return activeCell.col;
  return null;
}
