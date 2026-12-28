// Turns the text items of one PDF page (pdf.js) into lines, top to bottom, and tables into Markdown.
// Items on the same baseline are one row. A row splits into cells where the gap between items is wider
// than a character. Consecutive rows whose cells line up under the header row's columns become a
// Markdown table; any other row stays plain text. Pure helper: no browser APIs, covered by the Node tests.

/** Items whose baseline differs by less than this (in PDF units) are on the same row. */
const ROW_TOLERANCE = 2;
/** A gap wider than this many average characters starts a new cell. */
const CELL_GAP_CHARS = 1;
/** A cell starts in a table column when its x is within this distance of the header cell's x. */
const COLUMN_TOLERANCE = 10;

/** items: [{ str, transform: [a, b, c, d, x, y], width }] as returned by pdf.js getTextContent(). */
export function itemsToLines(items = []) {
  const parts = items
    .filter((item) => typeof item.str === "string" && item.str.trim() !== "")
    .map((item) => ({
      str: item.str,
      x: item.transform[4],
      y: item.transform[5],
      width: Number(item.width) || 0,
    }));
  const charWidth = averageCharWidth(parts);

  const rows = [];
  for (const part of [...parts].sort((a, b) => b.y - a.y || a.x - b.x)) {
    const row = rows.find((r) => Math.abs(r.y - part.y) <= ROW_TOLERANCE);
    if (row) row.items.push(part);
    else rows.push({ y: part.y, items: [part] });
  }
  return renderRows(rows.map((row) => ({ cells: toCells(row.items.sort((a, b) => a.x - b.x), charWidth) })));
}

/** Cells of one row: runs of items with small gaps between them. */
function toCells(items, charWidth) {
  const cells = [];
  let previousEnd = null;
  for (const item of items) {
    const startsCell = previousEnd === null || item.x - previousEnd > charWidth * CELL_GAP_CHARS;
    if (startsCell) cells.push({ x: item.x, text: item.str });
    else cells[cells.length - 1].text += ` ${item.str}`;
    previousEnd = item.x + item.width;
  }
  return cells.map((cell) => ({ x: cell.x, text: cell.text.replace(/[ \t]+/g, " ").trim() }));
}

/** Turns rows into text: tables where the rows line up, plain lines elsewhere. */
function renderRows(rows) {
  const out = [];
  let i = 0;
  while (i < rows.length) {
    const header = rows[i].cells;
    if (header.length >= 2) {
      const anchors = header.map((c) => c.x);
      let end = i + 1;
      while (end < rows.length && rows[end].cells.length >= 2 && rows[end].cells.every((c) => columnOf(anchors, c.x) !== -1)) {
        end += 1;
      }
      if (end - i >= 2) {
        out.push(markdownTable(rows.slice(i, end).map((r) => r.cells), anchors));
        i = end;
        continue;
      }
    }
    out.push(header.map((c) => c.text).join(header.length >= 2 ? " | " : " "));
    i += 1;
  }
  return out.filter(Boolean).join("\n");
}

/** Index of the column whose header x is nearest, or -1 when none is close enough. */
function columnOf(anchors, x) {
  let best = -1;
  let bestDistance = COLUMN_TOLERANCE;
  anchors.forEach((anchor, index) => {
    const distance = Math.abs(anchor - x);
    if (distance <= bestDistance) {
      best = index;
      bestDistance = distance;
    }
  });
  return best;
}

function markdownTable(rows, anchors) {
  const grid = rows.map((cells) => {
    const line = Array(anchors.length).fill("");
    for (const cell of cells) {
      const column = columnOf(anchors, cell.x);
      if (column !== -1) line[column] = [line[column], cell.text].filter(Boolean).join(" ");
    }
    return line.map((text) => text.replace(/\|/g, "/"));
  });
  const [header, ...body] = grid;
  return [
    `| ${header.join(" | ")} |`,
    `| ${anchors.map(() => "---").join(" | ")} |`,
    ...body.map((line) => `| ${line.join(" | ")} |`),
  ].join("\n");
}

/** Width per character from the items that carry a width; 5 when none does. */
function averageCharWidth(items) {
  const measured = items.filter((i) => i.width > 0 && i.str.length > 0);
  if (measured.length === 0) return 5;
  return measured.reduce((sum, i) => sum + i.width / i.str.length, 0) / measured.length;
}
