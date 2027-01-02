// Local text extraction for attachments. Everything runs in the browser: no file content leaves here
// to an extraction service. (PDFs and images are still sent as multimodal files, handled by the AI service.)
import * as XLSX from "xlsx";
import { strFromU8, unzipSync } from "fflate";
import { getExtension, OFFICE_FORMATS } from "./fileFormats.js";
import { attachmentMeta, traced } from "./activityLog.js";
import { headingLevel, joinMarkdownBlocks, markdownTable } from "./officeMarkdown.js";

// Directory and stream names of the OLE2 container that appear as text in every .doc.
const OLE_STREAM_NAMES = new Set([
  "Root Entry",
  "WordDocument",
  "SummaryInformation",
  "DocumentSummaryInformation",
  "1Table",
  "0Table",
  "Data",
  "CompObj",
  "ObjectPool",
]);

const LEGACY_NOTICE =
  "Extração aproximada de .doc antigo: o texto foi recuperado do arquivo binário. Formatação, tabelas e cabeçalhos podem se perder. Salve como .docx para uma leitura completa.";

// Cache por objeto File: o compositor valida (e extrai) ao anexar, e o envio reutiliza o resultado.
const cache = new WeakMap();

/**
 * Extrai o texto de um anexo.
 * Resolves with { text, notice }. `notice` carries warnings (such as the approximate .doc extraction).
 * Rejects with an Error when the file is corrupt or has no text.
 */
export function extractFileText(file) {
  if (!cache.has(file)) {
    const pending = traced("anexo", "Leitura do anexo", () => extractUncached(file), attachmentMeta([file])[0]);
    cache.set(file, pending);
    // Does not cache failures: a new attempt with the same object may work.
    pending.catch(() => cache.delete(file));
  }
  return cache.get(file);
}

async function extractUncached(file) {
  const ext = getExtension(file?.name);
  const office = OFFICE_FORMATS[ext];
  let result;
  if (office) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    try {
      result = extractOffice(office.kind, bytes);
    } catch (err) {
      throw new Error(`não consegui ler este ${office.label} (${err.message || "arquivo inválido"}).`, { cause: err });
    }
  } else {
    result = { text: await file.text(), notice: null };
  }
  if (!result.text.trim()) {
    throw new Error("não há texto extraível neste arquivo.");
  }
  return result;
}

function extractOffice(kind, bytes) {
  switch (kind) {
    case "spreadsheet":
      return { text: extractSpreadsheet(bytes), notice: null };
    case "word":
      return { text: extractDocx(bytes), notice: null };
    case "slides":
      return { text: extractPptx(bytes), notice: null };
    case "word-legacy":
      return { text: extractLegacyDoc(bytes), notice: LEGACY_NOTICE };
    default:
      throw new Error("formato sem extrator");
  }
}

/** Each sheet becomes a CSV block with a title. Applies to .xlsx and .ods. */
export function extractSpreadsheet(bytes) {
  const workbook = XLSX.read(bytes, { type: "array" });
  return workbook.SheetNames.map((name) => {
    const csv = XLSX.utils.sheet_to_csv(workbook.Sheets[name], { blankrows: false });
    return `## Planilha: ${name}\n${csv.trim()}`.trimEnd();
  }).join("\n\n");
}

/**
 * Lê word/document.xml na ordem do corpo. Títulos (estilos Heading/Título) viram cabeçalhos Markdown,
 * itens de lista viram "- " (com recuo pelo nível), e cada tabela vira uma tabela Markdown.
 */
export function extractDocx(bytes) {
  const entries = unzipSync(bytes, { filter: (f) => f.name === "word/document.xml" });
  const xml = entries["word/document.xml"];
  if (!xml) throw new Error("documento Word sem word/document.xml");
  const source = strFromU8(xml);
  const body = source.match(/<w:body>([\s\S]*)<\/w:body>/)?.[1] ?? source;
  // Top-level tables and paragraphs, in document order: a table is matched first, so its cells are not read as paragraphs.
  const blocks = body.match(/<w:tbl>[\s\S]*?<\/w:tbl>|<w:p[\s>][\s\S]*?<\/w:p>/g) || [];
  return joinMarkdownBlocks(
    blocks.map((block) => (block.startsWith("<w:tbl>") ? docxTable(block) : docxParagraph(block)))
  );
}

/** The text of one Word paragraph. Tabs and line breaks are kept; the tags are removed in one pass. */
function docxParagraphText(p) {
  // A single pass: only the content of <w:t> is decoded, and the tags are never removed afterwards.
  const TOKEN = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\/>|<w:br\/>|<[^>]+>/g;
  return p.replace(TOKEN, (match, text) => {
    if (text !== undefined) return decodeXml(text);
    if (match === "<w:tab/>") return "\t";
    if (match === "<w:br/>") return "\n";
    return "";
  });
}

function docxParagraph(p) {
  const text = docxParagraphText(p).trim();
  if (!text) return "";
  const style = p.match(/<w:pStyle w:val="([^"]+)"/)?.[1] ?? "";
  const level = headingLevel(style);
  if (level) return `${"#".repeat(level)} ${text}`;
  if (/<w:numPr>/.test(p)) {
    const depth = Number(p.match(/<w:ilvl w:val="(\d+)"/)?.[1] ?? 0);
    return `${"  ".repeat(depth)}- ${text}`;
  }
  return text;
}

/** A Word table as Markdown: each cell is its paragraphs joined by a space. */
function docxTable(tbl) {
  const rows = (tbl.match(/<w:tr[\s>][\s\S]*?<\/w:tr>/g) || []).map((row) =>
    (row.match(/<w:tc[\s>][\s\S]*?<\/w:tc>/g) || []).map((cell) =>
      (cell.match(/<w:p[\s>][\s\S]*?<\/w:p>/g) || [])
        .map((p) => docxParagraphText(p).trim())
        .filter(Boolean)
        .join(" ")
    )
  );
  return markdownTable(rows);
}

/**
 * Reads each slide in numeric order, as "## Slide N". The title becomes a "###" heading, body text
 * becomes list items (with the level of the paragraph), and tables become Markdown tables.
 * Speaker notes are not included.
 */
export function extractPptx(bytes) {
  const entries = unzipSync(bytes, { filter: (f) => /^ppt\/slides\/slide\d+\.xml$/.test(f.name) });
  const slides = Object.keys(entries)
    .map((name) => ({ number: Number(name.match(/slide(\d+)\.xml$/)[1]), name }))
    .sort((a, b) => a.number - b.number);
  if (slides.length === 0) throw new Error("apresentação sem slides");
  return slides
    .map(({ number, name }) => {
      const xml = strFromU8(entries[name]);
      // Shapes and tables in slide order. A slide with none of them is read as one block.
      const shapes = xml.match(/<p:sp[\s>][\s\S]*?<\/p:sp>|<p:graphicFrame[\s>][\s\S]*?<\/p:graphicFrame>/g) || [xml];
      const blocks = shapes.map(pptxShape);
      return [`## Slide ${number}`, joinMarkdownBlocks(blocks)].join("\n\n");
    })
    .join("\n\n");
}

/** The text of one DrawingML paragraph. */
function pptxParagraphText(p) {
  const TOKEN = /<a:t(?:\s[^>]*)?>([\s\S]*?)<\/a:t>|<[^>]+>/g;
  return p.replace(TOKEN, (_, text) => (text === undefined ? "" : decodeXml(text))).trim();
}

/** One shape of a slide: a table, a title, body list items, or plain text. "" when it has no text. */
function pptxShape(shape) {
  if (shape.includes("<a:tbl>")) {
    const rows = (shape.match(/<a:tr[\s>][\s\S]*?<\/a:tr>/g) || []).map((row) =>
      (row.match(/<a:tc[\s>][\s\S]*?<\/a:tc>/g) || []).map((cell) =>
        (cell.match(/<a:p[\s>][\s\S]*?<\/a:p>/g) || []).map(pptxParagraphText).filter(Boolean).join(" ")
      )
    );
    return markdownTable(rows);
  }
  const isTitle = /<p:ph[^>]*\btype="(?:title|ctrTitle)"/.test(shape);
  const isPlaceholder = /<p:ph[\s/>]/.test(shape);
  return (shape.match(/<a:p[\s>][\s\S]*?<\/a:p>/g) || [])
    .map((p) => {
      const text = pptxParagraphText(p);
      if (!text) return "";
      if (isTitle) return `### ${text}`;
      const depth = Number(p.match(/<a:pPr[^>]*\blvl="(\d+)"/)?.[1] ?? 0);
      return isPlaceholder ? `${"  ".repeat(depth)}- ${text}` : text;
    })
    .filter(Boolean)
    .join("\n");
}

/**
 * Binary .doc (Word 97-2003): with no reliable lightweight library, recovers readable text runs
 * in ASCII and UTF-16LE. Formatting and tables are not preserved.
 */
export function extractLegacyDoc(bytes) {
  const isOle = bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0;
  if (!isOle) throw new Error("o arquivo não tem a estrutura binária do .doc antigo");

  const found = [];
  const isAsciiText = (c) => (c >= 0x20 && c <= 0x7e) || c === 0x09 || c === 0x0a || c === 0x0d;
  const isWideText = (c) => isAsciiText(c) || (c >= 0xa0 && c <= 0x24f) || (c >= 0x2000 && c <= 0x206f);

  // Passo 1: texto de 8 bits (cp1252 é aproximado como ASCII+Latin-1).
  collectRuns(bytes, 1, (offset) => bytes[offset], isAsciiText, 16, found);
  // Step 2: UTF-16LE text, the most common format in modern Word.
  collectRuns(bytes, 2, (offset) => bytes[offset] | (bytes[offset + 1] << 8), isWideText, 8, found);

  return found
    .sort((a, b) => a.offset - b.offset)
    .map((run) => run.text.replace(/\s+/g, " ").trim())
    .filter((line) => line && !OLE_STREAM_NAMES.has(line))
    .join("\n");
}

function collectRuns(bytes, step, readUnit, isText, minLength, found) {
  let start = -1;
  let buffer = "";
  for (let offset = 0; offset + step <= bytes.length; offset += step) {
    const code = readUnit(offset);
    if (isText(code)) {
      if (start === -1) start = offset;
      buffer += String.fromCharCode(code);
    } else {
      if (buffer.length >= minLength) found.push({ offset: start, text: buffer });
      start = -1;
      buffer = "";
    }
  }
  if (buffer.length >= minLength) found.push({ offset: start, text: buffer });
}

function decodeXml(text) {
  return text
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}
