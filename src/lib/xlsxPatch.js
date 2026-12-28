// Changes single cells inside an .xlsx by editing its sheet XML. Everything else in the file (styles,
// colours, borders, merges, other sheets, column widths) stays byte-for-byte as it was. SheetJS
// cannot be used for this: its community build drops cell styles when it writes a file.
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
const escapeXml = (text) => String(text).replace(/[&<>"]/g, (ch) => ESC[ch]);
const unescapeXml = (text) =>
  text.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");

/**
 * Applies cell edits to the named sheets of an .xlsx.
 * edits: [{ name, cells: { "A1": value }, clear: ["B2"] }] where value is text, number, boolean or
 * "=formula". Returns { bytes, applied, skipped } where skipped lists sheets that do not exist.
 */
export function patchXlsxCells(bytes, edits) {
  const files = unzipSync(bytes);
  const workbookXml = strFromU8(files["xl/workbook.xml"]);
  const relsXml = strFromU8(files["xl/_rels/workbook.xml.rels"]);
  const sheetPaths = sheetPathsByName(workbookXml, relsXml);
  const applied = [];
  const skipped = [];
  for (const { name, cells = {}, clear = [], cached = {} } of edits) {
    const path = sheetPaths.get(name);
    if (!path || !files[path]) {
      skipped.push(name);
      continue;
    }
    files[path] = strToU8(patchSheetXml(strFromU8(files[path]), cells, clear, cached));
    applied.push(name);
  }
  if (applied.length) dropCalcChain(files);
  return { bytes: new Uint8Array(zipSync(files)), applied, skipped };
}

export function sheetPathsByName(workbookXml, relsXml) {
  const targets = new Map();
  for (const [, tag] of relsXml.matchAll(/<Relationship\b([^>]*)\/?>/g)) {
    const id = attr(tag, "Id");
    const target = attr(tag, "Target");
    if (id && target) targets.set(id, target.replace(/^\/?(xl\/)?/, "xl/"));
  }
  const map = new Map();
  for (const [, tag] of workbookXml.matchAll(/<sheet\b([^>]*)\/?>/g)) {
    const name = unescapeXml(attr(tag, "name") || "");
    const rid = attr(tag, "r:id");
    if (name && rid && targets.has(rid)) map.set(name, targets.get(rid));
  }
  return map;
}

function attr(tag, key) {
  const match = tag.match(new RegExp(`\\s${key}="([^"]*)"`));
  return match ? unescapeXml(match[1]) : null;
}

// The calculation chain lists formula cells; once cells change it can disagree with the file, which
// makes Excel offer a repair. Removing it is safe: Excel rebuilds it.
function dropCalcChain(files) {
  if (!files["xl/calcChain.xml"]) return;
  delete files["xl/calcChain.xml"];
  if (files["xl/_rels/workbook.xml.rels"]) {
    files["xl/_rels/workbook.xml.rels"] = strToU8(
      strFromU8(files["xl/_rels/workbook.xml.rels"]).replace(/<Relationship\b[^>]*calcChain[^>]*\/>/g, "")
    );
  }
  if (files["[Content_Types].xml"]) {
    files["[Content_Types].xml"] = strToU8(
      strFromU8(files["[Content_Types].xml"]).replace(/<Override\b[^>]*calcChain[^>]*\/>/g, "")
    );
  }
}

/** Rewrites the sheetData of one worksheet. Cells not touched keep their original XML. */
export function patchSheetXml(xml, cells, clear = [], cached = {}) {
  const sheetDataOpen = /<sheetData\b[^>]*\/>|<sheetData\b[^>]*>/.exec(xml);
  if (!sheetDataOpen) throw new Error("planilha sem sheetData");
  let body;
  let start = sheetDataOpen.index;
  let end;
  if (sheetDataOpen[0].endsWith("/>")) {
    body = "";
    end = start + sheetDataOpen[0].length;
  } else {
    const close = xml.indexOf("</sheetData>", start);
    if (close === -1) throw new Error("planilha com sheetData incompleto");
    body = xml.slice(start + sheetDataOpen[0].length, close);
    end = close + "</sheetData>".length;
  }

  const rows = parseRows(body);
  for (const [ref, value] of Object.entries(cells)) {
    const { row, col } = splitRef(ref);
    const entry = rows.get(row) || { attrs: ` r="${row}"`, cells: new Map() };
    const old = entry.cells.get(col);
    const style = old ? styleAttr(old) : "";
    entry.cells.set(col, { ref, xml: cellXml(ref, style, value, cached[ref]) });
    rows.set(row, entry);
  }
  for (const ref of clear) {
    const { row, col } = splitRef(ref);
    const entry = rows.get(row);
    if (!entry || !entry.cells.has(col)) continue;
    const style = styleAttr(entry.cells.get(col));
    entry.cells.set(col, { ref, xml: `<c r="${ref}"${style}/>` });
  }

  const newBody = [...rows.keys()]
    .sort((a, b) => a - b)
    .map((r) => {
      const entry = rows.get(r);
      const cellList = [...entry.cells.keys()].sort((a, b) => a - b).map((c) => entry.cells.get(c).xml);
      return cellList.length ? `<row${entry.attrs}>${cellList.join("")}</row>` : `<row${entry.attrs}/>`;
    })
    .join("");

  let out = xml.slice(0, start) + `<sheetData>${newBody}</sheetData>` + xml.slice(end);
  out = updateDimension(out, rows);
  return out;
}

function parseRows(body) {
  const rows = new Map();
  for (const [rowXml] of body.matchAll(/<row\b[^>]*\/>|<row\b[^>]*>[\s\S]*?<\/row>/g)) {
    const open = /<row\b[^>]*>/.exec(rowXml)[0];
    const number = Number(attr(open, "r"));
    const attrs = open.replace(/^<row/, "").replace(/\/?>$/, "");
    const cells = new Map();
    for (const [cellXml] of rowXml.matchAll(/<c\b[^>]*\/>|<c\b[^>]*>[\s\S]*?<\/c>/g)) {
      const ref = attr(cellXml, "r");
      if (!ref) continue;
      cells.set(splitRef(ref).col, { ref, xml: cellXml });
    }
    rows.set(number, { attrs, cells });
  }
  return rows;
}

function styleAttr(cell) {
  const match = cell.xml.match(/\ss="\d+"/);
  return match ? match[0] : "";
}

function cellXml(ref, style, value, cachedValue) {
  if (value === null || value === undefined || value === "") return `<c r="${ref}"${style}/>`;
  if (typeof value === "boolean") return `<c r="${ref}"${style} t="b"><v>${value ? 1 : 0}</v></c>`;
  if (typeof value === "number" && Number.isFinite(value)) return `<c r="${ref}"${style}><v>${value}</v></c>`;
  const text = String(value);
  if (text.length > 1 && text.startsWith("=")) {
    // A cached value lets every viewer show the result without recalculating.
    const v = typeof cachedValue === "number" && Number.isFinite(cachedValue) ? `<v>${cachedValue}</v>` : "";
    return `<c r="${ref}"${style}><f>${escapeXml(text.slice(1))}</f>${v}</c>`;
  }
  return `<c r="${ref}"${style} t="inlineStr"><is><t xml:space="preserve">${escapeXml(text)}</t></is></c>`;
}

// Column letters to numbers: A=1 ... Z=26, AA=27.
function colNumber(letters) {
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n;
}

function splitRef(ref) {
  const match = /^([A-Z]+)(\d+)$/.exec(ref);
  if (!match) throw new Error(`endereço inválido: ${ref}`);
  return { row: Number(match[2]), col: colNumber(match[1]) };
}

// Keeps <dimension ref> in step with the cells that now exist, so readers size the grid correctly.
function updateDimension(xml, rows) {
  let minR = Infinity;
  let minC = Infinity;
  let maxR = 0;
  let maxC = 0;
  for (const [r, entry] of rows) {
    for (const c of entry.cells.keys()) {
      minR = Math.min(minR, r);
      maxR = Math.max(maxR, r);
      minC = Math.min(minC, c);
      maxC = Math.max(maxC, c);
    }
  }
  if (maxR === 0) return xml;
  const ref = `${colLetters(minC)}${minR}:${colLetters(maxC)}${maxR}`;
  if (/<dimension\b[^>]*\/>/.test(xml)) return xml.replace(/<dimension\b[^>]*\/>/, `<dimension ref="${ref}"/>`);
  return xml;
}

function colLetters(n) {
  let s = "";
  let x = n;
  while (x > 0) {
    const m = (x - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    x = Math.floor((x - 1) / 26);
  }
  return s;
}
