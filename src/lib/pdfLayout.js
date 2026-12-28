// Turns the text items of one PDF page (pdf.js) into lines, top to bottom.
// Items on the same baseline become one line. A wide gap between two items on that line becomes " | ",
// so the columns of a table stay visible. Pure helper: no browser APIs, covered by the Node test suite.

/** Items whose baseline differs by less than this (in PDF units) are on the same line. */
const LINE_TOLERANCE = 2;
/** A gap wider than this many average characters starts a new column. */
const COLUMN_GAP_CHARS = 2.5;

/** items: [{ str, transform: [a, b, c, d, x, y], width }] as returned by pdf.js getTextContent(). */
export function itemsToLines(items = []) {
  const parts = items
    .filter((item) => typeof item.str === "string" && item.str.trim() !== "")
    .map((item) => ({
      str: item.str,
      x: item.transform[4],
      y: item.transform[5],
      width: Number(item.width) || 0,
    }))
    .sort((a, b) => b.y - a.y || a.x - b.x);

  const rows = [];
  for (const part of parts) {
    const row = rows.find((r) => Math.abs(r.y - part.y) <= LINE_TOLERANCE);
    if (row) row.items.push(part);
    else rows.push({ y: part.y, items: [part] });
  }

  return rows
    .map((row) => lineText(row.items.sort((a, b) => a.x - b.x)))
    .filter(Boolean)
    .join("\n");
}

function lineText(items) {
  const charWidth = averageCharWidth(items);
  let line = "";
  let previousEnd = null;
  for (const item of items) {
    if (previousEnd === null) {
      line = item.str;
    } else {
      const gap = item.x - previousEnd;
      line += gap > charWidth * COLUMN_GAP_CHARS ? " | " : " ";
      line += item.str;
    }
    previousEnd = item.x + item.width;
  }
  return line.replace(/[ \t]+/g, " ").trim();
}

/** Width per character from the items that carry a width; 5 when none does. */
function averageCharWidth(items) {
  const measured = items.filter((i) => i.width > 0 && i.str.length > 0);
  if (measured.length === 0) return 5;
  return measured.reduce((sum, i) => sum + i.width / i.str.length, 0) / measured.length;
}
