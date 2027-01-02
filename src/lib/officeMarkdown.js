// Pure helpers that turn the parts of an Office file (Word, PowerPoint) into Markdown: headings, list items
// and tables. The Canvas shows Markdown tables, so a table read from a file keeps its rows and columns.

/**
 * Heading level of a paragraph style id: "Heading2" or the Portuguese "Ttulo2" is 2, "Title" or "Ttulo" is 1.
 * 0 when the style is not a heading.
 */
export function headingLevel(styleId = "") {
  if (/^(?:title|ttulo|t[ií]tulo)$/i.test(styleId)) return 1;
  const match = String(styleId).match(/^(?:heading|ttulo|t[ií]tulo)\s?([1-6])$/i);
  return match ? Number(match[1]) : 0;
}

/**
 * A Markdown table from rows of cell texts. The first row is the header. Short rows are padded, line breaks
 * inside a cell become spaces, and a pipe inside a cell is escaped. "" when there is no cell at all.
 */
export function markdownTable(rows = []) {
  const clean = rows
    .filter((row) => row.length > 0)
    .map((row) => row.map((cell) => String(cell ?? "").replace(/\s+/g, " ").replace(/\|/g, "\\|").trim()));
  const width = Math.max(0, ...clean.map((row) => row.length));
  if (width === 0) return "";
  const padded = clean.map((row) => Array.from({ length: width }, (_, i) => row[i] ?? ""));
  const line = (cells) => `| ${cells.join(" | ")} |`;
  const [header, ...body] = padded;
  return [line(header), line(Array(width).fill("---")), ...body.map(line)].join("\n");
}

const isListItem = (block) => /^ *- /.test(block);

/**
 * Joins Markdown blocks (paragraphs, headings, lists, tables) with a blank line between them, so each
 * paragraph and table renders on its own. Consecutive list items stay together. Empty blocks are dropped.
 */
export function joinMarkdownBlocks(blocks = []) {
  const kept = blocks.filter(Boolean);
  return kept
    .reduce((text, block, i) => {
      if (i === 0) return block;
      const sep = isListItem(kept[i - 1]) && isListItem(block) ? "\n" : "\n\n";
      return text + sep + block;
    }, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
