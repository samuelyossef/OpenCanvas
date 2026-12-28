import * as XLSX from "xlsx";
import { t } from "../i18n/index.js";
// Pure parsers (no React) for tables and charts in the chat.
// Used by DataElements.jsx and the message renderer. They do not change
// src/lib/utils.js, which still serves the Canvas spreadsheet flow.

export const MAX_TABLE_RENDER_ROWS = 500;
export const MAX_CHART_POINTS = 200;
export const MAX_CHART_SERIES = 4;
const CHART_TYPES = ["bar", "line", "area", "pie", "table"];
const NUMERIC_CELL = /^-?\d+([.,]\d+)?$/;
const TABLE_SEPARATOR = /^\|?[\s:-]+\|[\s|:-]+$/;

export function stripInlineMarkdown(value = "") {
  return String(value || "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1 ($2)")
    .trim();
}

/**
 * Converte células como "R$ 1.234,56", "45%", "-3" ou "1234.5" em número.
 * Thousands rule: when there is a comma, the dot is the thousands separator (pt-BR).
 * Without a comma, "1.234" (a dot followed by exactly three digits in groups)
 * é lido como milhar; "1.5" e "3.14" continuam decimais.
 * Returns null when the cell is not numeric.
 */
export function parseSortableNumber(val = "") {
  let clean = stripInlineMarkdown(val).replace(/[R$€£¥\s%\u00a0]/g, "");
  if (!clean) return null;

  if (clean.includes(",")) {
    if ((clean.match(/,/g) || []).length > 1) return null;
    clean = clean.replace(/\./g, "").replace(",", ".");
  } else if (/^-?\d{1,3}(\.\d{3})+$/.test(clean)) {
    clean = clean.replace(/\./g, "");
  }

  if (!/^-?\d+(\.\d+)?$/.test(clean)) return null;
  const num = Number(clean);
  return Number.isFinite(num) ? num : null;
}

export function parseMarkdownTableLines(lines = []) {
  const parseRow = (row) =>
    String(row || "")
      .trim()
      .replace(/^\|/, "")
      .replace(/\|$/, "")
      .split("|")
      .map((c) => c.trim());

  const headers = parseRow(lines[0]);
  const alignments = parseRow(lines[1]).map((cell) => {
    const starts = cell.startsWith(":");
    const ends = cell.endsWith(":");
    if (starts && ends) return "center";
    if (ends) return "right";
    return "left";
  });

  const rows = lines.slice(2).map((line) => {
    const parsed = parseRow(line);
    return headers.map((_, idx) => parsed[idx] ?? "");
  });

  return { headers, alignments, rows };
}

/**
 * Protects against CSV injection: cells that start with = + - @ tab or CR
 * ganham apóstrofo, exceto números válidos (ex.: "-3" continua "-3").
 */
export function tableToCsv(headers = [], rows = []) {
  const escapeCell = (val) => {
    const clean = stripInlineMarkdown(val);
    const isNumber = NUMERIC_CELL.test(clean);
    const safe = !isNumber && /^[=+\-@\t\r]/.test(clean) ? `'${clean}` : clean;
    return /[",\n\r;]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const headerLine = headers.map(escapeCell).join(",");
  const bodyLines = rows.map((r) => headers.map((_, i) => escapeCell(r[i] ?? "")).join(","));
  return [headerLine, ...bodyLines].join("\n");
}

export function tableToMarkdown(headers = [], rows = [], alignments = []) {
  const cleanCell = (v) => String(v ?? "").replace(/\|/g, "\\|").replace(/\n/g, " ").trim();
  const sep = headers.map((_, i) => {
    const align = alignments[i] || "left";
    if (align === "center") return ":---:";
    if (align === "right") return "---:";
    return "---";
  });
  const headStr = `| ${headers.map(cleanCell).join(" | ")} |`;
  const sepStr = `| ${sep.join(" | ")} |`;
  const rowStrs = rows.map((r) => `| ${headers.map((_, i) => cleanCell(r[i])).join(" | ")} |`);
  return [headStr, sepStr, ...rowStrs].join("\n");
}

function buildTableModel(parsed) {
  return {
    headers: parsed.headers,
    alignments: parsed.alignments,
    rows: parsed.rows,
    markdown: tableToMarkdown(parsed.headers, parsed.rows, parsed.alignments),
    csv: tableToCsv(parsed.headers, parsed.rows),
  };
}

/** Extrai tabelas Markdown de um texto, ignorando blocos de código. */
export function extractMarkdownTables(text = "") {
  return splitChatContent(text)
    .filter((seg) => seg.type === "table")
    .map((seg, idx) => ({ index: idx + 1, ...seg.table }));
}

/**
 * Splits the content of a message into segments:
 *  - { type: "text", text }     plain text (or a code block that is not a chart)
 *  - { type: "table", table }   Markdown table (headers, rows, alignments, markdown, csv)
 *  - { type: "chart", config }  ```chart block with valid JSON
 * A ```chart block with invalid JSON becomes text, without breaking the message.
 */
export function splitChatContent(text = "") {
  const lines = String(text || "").split("\n");
  const segments = [];
  let buffer = [];
  const flushText = () => {
    if (buffer.length > 0) {
      segments.push({ type: "text", text: buffer.join("\n") });
      buffer = [];
    }
  };

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const fence = line.match(/^\s*```\s*([\w-]*)\s*$/);

    if (fence) {
      // Looks for the closing fence; without one, the rest stays as text.
      let j = i + 1;
      while (j < lines.length && !/^\s*```\s*$/.test(lines[j])) j += 1;
      if (j < lines.length) {
        const lang = fence[1].toLowerCase();
        if (lang === "chart" || lang === "json") {
          const config = parseChartFence(lang, lines.slice(i + 1, j).join("\n"));
          flushText();
          if (config) {
            segments.push({ type: "chart", config });
          } else {
            segments.push({ type: "text", text: lines.slice(i, j + 1).join("\n") });
          }
        } else {
          buffer.push(...lines.slice(i, j + 1));
        }
        i = j + 1;
        continue;
      }
    }

    if (line.includes("|") && i + 1 < lines.length && TABLE_SEPARATOR.test(lines[i + 1].trim())) {
      let j = i + 2;
      while (j < lines.length && lines[j].trim().includes("|") && !/^[-*_]{3,}$/.test(lines[j].trim())) {
        j += 1;
      }
      const parsed = parseMarkdownTableLines(lines.slice(i, j));
      if (parsed.headers.length > 0) {
        flushText();
        segments.push({ type: "table", table: buildTableModel(parsed) });
        i = j;
        continue;
      }
    }

    buffer.push(line);
    i += 1;
  }
  flushText();
  return segments;
}

export function parseCsvToTable(rawText = "") {
  const lines = String(rawText || "")
    .replace(/^\ufeff/, "")
    .split(/\r?\n/)
    .filter((l) => l.trim().length > 0);
  if (lines.length < 2) return null;

  const firstLine = lines[0];
  const counts = {
    ";": (firstLine.match(/;/g) || []).length,
    ",": (firstLine.match(/,/g) || []).length,
    "\t": (firstLine.match(/\t/g) || []).length,
  };
  const delimiter = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] || ",";

  const splitCsvLine = (line) => {
    const cells = [];
    let current = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === delimiter && !inQuotes) {
        cells.push(current.trim());
        current = "";
      } else {
        current += ch;
      }
    }
    cells.push(current.trim());
    return cells;
  };

  const headers = splitCsvLine(lines[0]).map((h, idx) => h || `Coluna ${idx + 1}`);
  const rows = lines.slice(1).map((line) => {
    const parsed = splitCsvLine(line);
    return headers.map((_, idx) => parsed[idx] ?? "");
  });
  return { headers, rows };
}

export function parseXmlToTable(rawText = "") {
  if (typeof DOMParser === "undefined") return null;
  try {
    const doc = new DOMParser().parseFromString(String(rawText || ""), "text/xml");
    if (doc.querySelector("parsererror")) return null;

    const allElements = Array.from(doc.getElementsByTagName("*"));
    const tagGroups = new Map();
    for (const el of allElements) {
      if (el === doc.documentElement) continue;
      const hasLeafData = el.children.length > 0 || el.attributes.length > 0;
      if (!hasLeafData) continue;
      const list = tagGroups.get(el.tagName) || [];
      list.push(el);
      tagGroups.set(el.tagName, list);
    }

    let recordNodes = [];
    for (const [, nodes] of tagGroups.entries()) {
      if (nodes.length >= 2 && nodes.length > recordNodes.length) recordNodes = nodes;
    }
    if (recordNodes.length === 0) {
      recordNodes = Array.from(doc.documentElement?.children || []);
    }
    if (recordNodes.length === 0) return null;

    const headerSet = new Set();
    const extractedObjects = recordNodes.map((node) => {
      const obj = {};
      for (const attr of Array.from(node.attributes || [])) {
        const key = `@${attr.name}`;
        headerSet.add(key);
        obj[key] = attr.value;
      }
      if (node.children.length === 0) {
        headerSet.add(node.tagName);
        obj[node.tagName] = (node.textContent || "").trim();
      } else {
        for (const child of Array.from(node.children)) {
          const key = child.tagName;
          headerSet.add(key);
          obj[key] = (child.textContent || "").trim();
        }
      }
      return obj;
    });

    const headers = Array.from(headerSet);
    if (headers.length === 0) return null;
    const rows = extractedObjects.map((obj) => headers.map((h) => obj[h] ?? ""));
    return { headers, rows };
  } catch {
    return null;
  }
}

export function parseJsonToTable(rawText = "") {
  try {
    const parsed = JSON.parse(String(rawText || ""));
    const list = Array.isArray(parsed)
      ? parsed
      : Object.values(parsed || {}).find((v) => Array.isArray(v) && v.length > 0 && typeof v[0] === "object");
    if (!Array.isArray(list) || list.length === 0 || typeof list[0] !== "object") return null;

    const headerSet = new Set();
    list.forEach((item) => {
      if (item && typeof item === "object") Object.keys(item).forEach((k) => headerSet.add(k));
    });
    const headers = Array.from(headerSet);
    const rows = list.map((item) =>
      headers.map((h) => {
        const val = item?.[h];
        if (val === null || val === undefined) return "";
        return typeof val === "object" ? JSON.stringify(val) : String(val);
      })
    );
    return { headers, rows };
  } catch {
    return null;
  }
}

export function buildChartConfigFromTable(table, title = t("data.chartDataView")) {
  if (!table || !table.headers?.length || !table.rows?.length) return null;
  const { headers, rows } = table;

  const numericColIndices = [];
  headers.forEach((_, colIdx) => {
    let numericHits = 0;
    for (const r of rows) {
      if (parseSortableNumber(r[colIdx]) !== null) numericHits += 1;
    }
    if (numericHits > 0 && numericHits >= Math.ceil(rows.length * 0.5)) {
      numericColIndices.push(colIdx);
    }
  });
  if (numericColIndices.length === 0) return null;

  const labelColIdx = headers.findIndex((_, idx) => !numericColIndices.includes(idx));
  const labelIdx = labelColIdx === -1 ? 0 : labelColIdx;
  const seriesIndices = numericColIndices.filter((idx) => idx !== labelIdx).slice(0, MAX_CHART_SERIES);
  if (seriesIndices.length === 0) return null;

  const xKey = headers[labelIdx] || "Item";
  const series = seriesIndices.map((idx) => headers[idx]);
  const data = rows.slice(0, 40).map((r, rIdx) => {
    const point = { [xKey]: stripInlineMarkdown(r[labelIdx]) || `#${rIdx + 1}` };
    seriesIndices.forEach((cIdx) => {
      point[headers[cIdx]] = parseSortableNumber(r[cIdx]) ?? 0;
    });
    return point;
  });

  return { type: "bar", title, xKey, series, data };
}

/**
 * Cleans "almost valid" JSON from a model: removes // comments outside strings
 * (whole line or end of line) and trailing commas before } or ].
 */
export function cleanJsonLike(text = "") {
  let out = "";
  let inString = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inString) {
      out += ch;
      if (ch === "\\") {
        out += text[i + 1] ?? "";
        i += 1;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      out += ch;
    } else if (ch === "/" && text[i + 1] === "/") {
      while (i < text.length && text[i] !== "\n") i += 1;
      out += "\n";
    } else if (ch === ",") {
      const next = text.slice(i + 1).match(/^\s*([}\]])/);
      if (!next) out += ch;
    } else {
      out += ch;
    }
  }
  return out;
}

/** Decide se um bloco de código (lang chart ou json) vira gráfico. */
export function parseChartFence(lang = "", body = "") {
  const language = String(lang || "").toLowerCase();
  if (language !== "chart" && language !== "json") return null;
  if (language === "json" && !/"type"\s*:\s*"(bar|line|area|pie|table)"/.test(body)) return null;
  return parseChartBlock(body);
}

/**
 * Valida o JSON de um bloco ```chart. Aceita {type,title,xKey,series,data}.
 * Returns a normalized object or null; never throws.
 */
export function parseChartBlock(raw = "") {
  try {
    // Models often leave a trailing comma or line comments; both are accepted.
    const parsed = JSON.parse(cleanJsonLike(String(raw || "")));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    if (!Array.isArray(parsed.data) || parsed.data.length === 0) return null;

    const data = parsed.data
      .filter((row) => row && typeof row === "object" && !Array.isArray(row))
      .slice(0, MAX_CHART_POINTS)
      .map((row) => {
        const clean = {};
        for (const [k, v] of Object.entries(row)) {
          const key = String(k).slice(0, 80);
          if (typeof v === "number") clean[key] = Number.isFinite(v) ? v : 0;
          else clean[key] = String(v ?? "").slice(0, 200);
        }
        return clean;
      });
    if (data.length === 0) return null;

    const keys = Object.keys(data[0]);
    const xKey = typeof parsed.xKey === "string" && keys.includes(parsed.xKey) ? parsed.xKey : keys[0];
    const series = Array.isArray(parsed.series)
      ? parsed.series.filter((s) => typeof s === "string" && keys.includes(s) && s !== xKey).slice(0, MAX_CHART_SERIES)
      : [];

    return {
      type: CHART_TYPES.includes(parsed.type) ? parsed.type : "bar",
      title: typeof parsed.title === "string" ? parsed.title.slice(0, 120) : t("data.chartDefaultTitle"),
      xKey,
      series,
      data,
    };
  } catch {
    return null;
  }
}

const TABULAR_PREVIEW_MAX_BYTES = 512 * 1024;
const TABULAR_PREVIEW_MAX_ROWS = 100;
const TABULAR_PREVIEW_MAX_CELL = 100;

/**
 * Reads a small CSV/TSV/JSON/XML attachment and returns a tabular preview
 * ({ headers, rows, totalRows }) to show in the chat. Returns null when the
 * file is not tabular, is too large, or cannot be parsed.
 */
// Primeira aba da planilha como tabela: cabeçalho na primeira linha, valores como texto.
function parseFirstSheetToTable(bytes) {
  const workbook = XLSX.read(bytes, { type: "array" });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  if (!sheet) return null;
  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, blankrows: false, defval: "" });
  if (rows.length < 2) return null;
  return {
    headers: rows[0].map((v) => String(v)),
    rows: rows.slice(1).map((row) => row.map((v) => String(v))),
  };
}

function parseTextTable(kind, text) {
  return kind === "csv" ? parseCsvToTable(text) : kind === "json" ? parseJsonToTable(text) : parseXmlToTable(text);
}

export async function buildTabularPreview(file) {
  try {
    const name = String(file?.name || "").toLowerCase();
    const kind = /\.(csv|tsv)$/.test(name)
      ? "csv"
      : /\.json$/.test(name)
      ? "json"
      : /\.xml$/.test(name)
      ? "xml"
      : /\.(xlsx|ods)$/.test(name)
      ? "sheet"
      : null;
    if (!kind || !file || file.size > TABULAR_PREVIEW_MAX_BYTES) return null;

    const table =
      kind === "sheet"
        ? parseFirstSheetToTable(new Uint8Array(await file.arrayBuffer()))
        : await parseTextTable(kind, await file.text());
    if (!table || table.headers.length === 0 || table.rows.length === 0) return null;

    const clip = (v) => String(v ?? "").slice(0, TABULAR_PREVIEW_MAX_CELL);
    return {
      headers: table.headers.map(clip),
      rows: table.rows.slice(0, TABULAR_PREVIEW_MAX_ROWS).map((r) => r.map(clip)),
      totalRows: table.rows.length,
    };
  } catch {
    return null;
  }
}

/** Serializes a ```chart block back to Markdown. */
export function chartToFence(config) {
  return "```chart\n" + JSON.stringify(config, null, 2) + "\n```";
}

/**
 * Replaces the table or chart block with number `blockIndex` (counting only tables and charts,
 * na ordem do texto) e devolve o texto inteiro. Os demais blocos e textos são preservados.
 */
export function replaceChatBlock(text = "", blockIndex, next) {
  let k = -1;
  return splitChatContent(text)
    .map((seg) => {
      if (seg.type === "text") return seg.text;
      k += 1;
      if (k === blockIndex && next?.type === "table") {
        return tableToMarkdown(next.headers, next.rows, next.alignments);
      }
      if (k === blockIndex && next?.type === "chart") return chartToFence(next.config);
      return seg.type === "table" ? seg.table.markdown : chartToFence(seg.config);
    })
    .join("\n");
}
