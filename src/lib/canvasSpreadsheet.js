import * as XLSX from "xlsx";

import { splitChatContent } from "./dataParsers.js";
import {
  extractMarkdownTables,
  parseMarkdownTableLines,
  stripInlineMarkdown,
  tableToMarkdown,
} from "./utils.js";

const MAX_SHEET_NAME_LENGTH = 31;

function sanitizeSheetName(value) {
  return String(value || "")
    .replace(/[\[\]:*?/\\]/g, "-")
    .trim()
    .slice(0, MAX_SHEET_NAME_LENGTH)
    .trim();
}

function makeUniqueSheetName(candidate, usedNames) {
  const base = sanitizeSheetName(candidate) || "Tabela";
  let name = base;
  let suffix = 2;

  while (usedNames.has(name.toLowerCase())) {
    const suffixText = ` (${suffix})`;
    name = `${base
      .slice(0, MAX_SHEET_NAME_LENGTH - suffixText.length)
      .trim()}${suffixText}`;
    suffix += 1;
  }

  usedNames.add(name.toLowerCase());
  return name;
}

export function hasCanvasTables(content) {
  return extractMarkdownTables(content).length > 0;
}

// Conteúdo com bloco de gráfico (```chart) abre como documento, não como planilha,
// para que tabela e gráfico apareçam no Canvas exatamente como no chat.
export function hasCanvasChart(content) {
  return splitChatContent(content).some((segment) => segment.type === "chart");
}

export function createCanvasWorkbook(content, title = "Planilha") {
  const tables = extractMarkdownTables(content);
  if (tables.length === 0) return null;

  const workbook = XLSX.utils.book_new();
  const usedNames = new Set();

  tables.forEach((table, index) => {
    const fallbackName = `Tabela ${index + 1}`;
    const sheetName = makeUniqueSheetName(
      index === 0 ? sanitizeSheetName(title) || fallbackName : fallbackName,
      usedNames
    );
    const rows = [table.headers, ...table.rows].map((row) =>
      row.map((cell) => stripInlineMarkdown(cell ?? ""))
    );
    const sheet = XLSX.utils.aoa_to_sheet(rows);
    XLSX.utils.book_append_sheet(workbook, sheet, sheetName);
  });

  return XLSX.write(workbook, { type: "array", bookType: "xlsx" });
}

function normalizeSnapshotRows(rawRows) {
  const stringRows = rawRows.map((row) =>
    (Array.isArray(row) ? row : []).map((cell) => String(cell ?? ""))
  );

  let width = 0;
  stringRows.forEach((row) => {
    row.forEach((cell, index) => {
      if (cell.trim() !== "") width = Math.max(width, index + 1);
    });
  });

  const rows = stringRows.map((row) =>
    Array.from({ length: width }, (_, index) => row[index] ?? "")
  );

  while (
    rows.length > 0 &&
    rows[rows.length - 1].every((cell) => cell.trim() === "")
  ) {
    rows.pop();
  }

  if (rows.length === 0) return { headers: [], rows: [] };

  const [headers, ...body] = rows;
  return { headers, rows: body };
}

export function workbookBufferToTables(buffer) {
  if (!buffer) return [];

  const workbook = XLSX.read(buffer, { type: "array" });
  return workbook.SheetNames.map((name) => {
    const rawRows = XLSX.utils.sheet_to_json(workbook.Sheets[name], {
      header: 1,
      defval: "",
      blankrows: true,
      raw: false,
    });
    return normalizeSnapshotRows(rawRows);
  });
}

function findTableBlocks(content) {
  const text = String(content ?? "");
  const lines = text.split(/\r?\n/);
  const fenced = [];
  const fences = [];
  let openFence = -1;

  lines.forEach((line, index) => {
    if (!/^\s*```/.test(line)) return;
    if (openFence === -1) {
      openFence = index;
    } else {
      fences.push([openFence, index]);
      openFence = -1;
    }
  });

  // Só ignora cercas fechadas, igual a extractMarkdownTables.
  const isFenced = (index) =>
    fences.some(([start, end]) => index > start && index < end);

  const blocks = [];
  for (let i = 0; i < lines.length - 1; i += 1) {
    if (isFenced(i)) continue;

    if (
      lines[i].includes("|") &&
      /^\|?[\s:-]+\|[\s|:-]+$/.test(lines[i + 1].trim())
    ) {
      let end = i + 2;
      while (
        end < lines.length &&
        !isFenced(end) &&
        lines[end].trim().includes("|") &&
        !/^[-*_]{3,}$/.test(lines[end].trim())
      ) {
        end += 1;
      }
      blocks.push({ start: i, end, lines: lines.slice(i, end) });
      i = end - 1;
    }
  }

  return { lines, blocks };
}

function keepOriginalMarkdown(originalCell, nextValue) {
  const next = String(nextValue ?? "");
  if (originalCell == null) return next;
  return stripInlineMarkdown(originalCell) === stripInlineMarkdown(next)
    ? originalCell
    : next;
}

function renderTable(table, blockLines = []) {
  if (!table || !Array.isArray(table.headers) || table.headers.length === 0) {
    return null;
  }

  const original = blockLines.length
    ? parseMarkdownTableLines(blockLines)
    : { headers: [], rows: [], alignments: [] };

  const headers = table.headers.map((header, index) =>
    keepOriginalMarkdown(original.headers[index], header)
  );
  const rows = (table.rows || []).map((row, rowIndex) =>
    table.headers.map((_, columnIndex) =>
      keepOriginalMarkdown(
        original.rows?.[rowIndex]?.[columnIndex],
        row?.[columnIndex] ?? ""
      )
    )
  );

  return tableToMarkdown(headers, rows, original.alignments);
}

export function applyTablesToMarkdown(content = "", tables = []) {
  const text = String(content ?? "");
  if (!Array.isArray(tables) || tables.length === 0) return text;

  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const { lines, blocks } = findTableBlocks(text);
  const output = [];
  let cursor = 0;

  blocks.forEach((block, index) => {
    output.push(...lines.slice(cursor, block.start));
    const rendered = renderTable(tables[index], block.lines);
    output.push(...(rendered === null ? block.lines : rendered.split("\n")));
    cursor = block.end;
  });
  output.push(...lines.slice(cursor));

  const extraTables = tables
    .slice(blocks.length)
    .map((table) => renderTable(table))
    .filter((rendered) => rendered !== null);

  if (extraTables.length > 0) {
    while (output.length > 0 && output[output.length - 1].trim() === "") {
      output.pop();
    }
    extraTables.forEach((rendered) => {
      output.push("");
      output.push(...rendered.split("\n"));
    });
    output.push("");
  }

  return output.join(eol);
}
