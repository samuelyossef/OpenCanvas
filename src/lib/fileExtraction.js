// Local text extraction for attachments. Everything runs in the browser: no file content leaves here
// to an extraction service. (PDFs and images are still sent as multimodal files, handled by the AI service.)
import * as XLSX from "xlsx";
import { strFromU8, unzipSync } from "fflate";
import { getExtension, OFFICE_FORMATS } from "./fileFormats.js";
import { attachmentMeta, traced } from "./activityLog.js";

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

/** Lê os parágrafos de word/document.xml. Tabelas viram linhas de texto na ordem do documento. */
export function extractDocx(bytes) {
  const entries = unzipSync(bytes, { filter: (f) => f.name === "word/document.xml" });
  const xml = entries["word/document.xml"];
  if (!xml) throw new Error("documento Word sem word/document.xml");
  const paragraphs = strFromU8(xml).match(/<w:p[\s>][\s\S]*?<\/w:p>/g) || [];
  // A single pass: only the content of <w:t> is decoded, and the tags are never removed afterwards.
  const TOKEN = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\/>|<w:br\/>|<[^>]+>/g;
  return paragraphs
    .map((p) =>
      p.replace(TOKEN, (match, text) => {
        if (text !== undefined) return decodeXml(text);
        if (match === "<w:tab/>") return "\t";
        if (match === "<w:br/>") return "\n";
        return "";
      })
    )
    .map((line) => line.trimEnd())
    .filter((line) => line.trim() !== "")
    .join("\n");
}

/** Reads the text of each slide, in numeric order. Speaker notes are not included. */
export function extractPptx(bytes) {
  const entries = unzipSync(bytes, { filter: (f) => /^ppt\/slides\/slide\d+\.xml$/.test(f.name) });
  const slides = Object.keys(entries)
    .map((name) => ({ number: Number(name.match(/slide(\d+)\.xml$/)[1]), name }))
    .sort((a, b) => a.number - b.number);
  if (slides.length === 0) throw new Error("apresentação sem slides");
  return slides
    .map(({ number, name }) => {
      const xml = strFromU8(entries[name]);
      const TOKEN = /<a:t(?:\s[^>]*)?>([\s\S]*?)<\/a:t>|<[^>]+>/g;
      const lines = (xml.match(/<a:p[\s>][\s\S]*?<\/a:p>/g) || [])
        .map((p) => p.replace(TOKEN, (_, text) => (text === undefined ? "" : decodeXml(text))))
        .filter((line) => line.trim() !== "");
      return [`--- Slide ${number} ---`, ...lines].join("\n");
    })
    .join("\n\n");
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
