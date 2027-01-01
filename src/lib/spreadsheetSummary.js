// Resumo calculado de planilhas grandes. O texto que vai ao modelo cabe só uma fração das linhas; este
// resumo, calculado no app sobre todas as linhas, leva somas, médias e totais por grupo. Sem dependências.

/** Planilhas com menos linhas que isto cabem inteiras no texto: não precisam de resumo. */
export const SUMMARY_MIN_ROWS = 200;
/** Limite do resumo, em caracteres. */
export const SUMMARY_MAX_CHARS = 4000;

const SHEET_HEADER = /^## Planilha: (.*)$/m;

/** Lê uma linha de CSV com aspas. */
export function parseCsvLine(line) {
  const out = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') { cell += '"'; i += 1; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { out.push(cell); cell = ""; }
    else cell += ch;
  }
  out.push(cell);
  return out;
}

/** Número de uma célula: aceita 1234.5 e 1234,5. Vazio ou texto vira null. */
export function cellNumber(value) {
  const s = String(value ?? "").trim();
  if (!s) return null;
  const normalized = s.includes(",") && !s.includes(".") ? s.replace(",", ".") : s;
  return /^-?\d+(\.\d+)?$/.test(normalized) ? Number(normalized) : null;
}

/** Colunas de tempo ou de código (mês, ano, id...): não se somam, porque o total não significa nada. */
const TIME_OR_CODE = /\b(mes|ano|data|dia|trimestre|semestre|id|codigo|cod|cep|telefone|numero|num)\b/;
const plain = (s) => String(s).normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

const fmt = (n) => (Number.isInteger(n) ? String(n) : n.toLocaleString("pt-BR", { maximumFractionDigits: 2 }));

function sheetSummary(name, rows) {
  const [header, ...data] = rows;
  if (!header || data.length < SUMMARY_MIN_ROWS) return null;
  const columns = header.map((title, index) => {
    const values = data.map((row) => row[index] ?? "");
    const numbers = values.map(cellNumber);
    const numericCount = numbers.filter((n) => n !== null).length;
    return { title: title || `coluna ${index + 1}`, values, numbers, numeric: numericCount >= values.length * 0.9 && numericCount > 0 };
  });
  const lines = [`Aba "${name}": ${data.length} linhas.`];

  const measures = columns.filter((c) => c.numeric && !TIME_OR_CODE.test(plain(c.title)));
  for (const col of measures) {
    const nums = col.numbers.filter((n) => n !== null);
    const sum = nums.reduce((a, b) => a + b, 0);
    lines.push(`- ${col.title}: soma ${fmt(sum)}, média ${fmt(sum / nums.length)}, mínimo ${fmt(Math.min(...nums))}, máximo ${fmt(Math.max(...nums))}.`);
  }

  // Grupos: colunas de texto com poucos valores distintos, e até duas colunas numéricas somadas por grupo.
  const numericCols = measures.slice(0, 2);
  for (const col of columns.filter((c) => !c.numeric)) {
    const distinct = new Set(col.values.filter((v) => v !== ""));
    if (distinct.size < 2 || distinct.size > 15) continue;
    const groups = new Map();
    data.forEach((row, i) => {
      const key = col.values[i];
      if (key === "") return;
      const g = groups.get(key) || { count: 0, sums: numericCols.map(() => 0) };
      g.count += 1;
      numericCols.forEach((nc, j) => { g.sums[j] += nc.numbers[i] ?? 0; });
      groups.set(key, g);
    });
    lines.push(`Por ${col.title}:`);
    const ordered = [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true }));
    for (const [key, g] of ordered) {
      const sums = numericCols.map((nc, j) => `${nc.title} ${fmt(g.sums[j])}`).join(", ");
      lines.push(`- ${key}: ${g.count} linhas${sums ? `, ${sums}` : ""}`);
    }
    break; // uma coluna de grupo basta: a mais frequente de poucos valores
  }
  return lines.join("\n");
}

/**
 * Resumo de todas as abas grandes de um texto de planilha (o CSV de extractSpreadsheet). "" quando nenhuma
 * aba chega ao mínimo de linhas.
 */
/** Abas de um texto de planilha: [{ name, rows }], já lidas como linhas de células. */
export function splitSheets(text = "", { singleSheet = false } = {}) {
  const source = String(text);
  const sheets = singleSheet && !SHEET_HEADER.test(source)
    ? [{ name: "arquivo", csv: source }]
    : source.split(/^## Planilha: /m).slice(1).map((part) => {
        const newline = part.indexOf("\n");
        return newline === -1 ? { name: part, csv: "" } : { name: part.slice(0, newline), csv: part.slice(newline + 1) };
      });
  return sheets.map(({ name, csv }) => ({
    name: name.trim(),
    rows: csv.split("\n").filter((l) => l.trim() !== "").map(parseCsvLine),
  }));
}

export function spreadsheetSummary(text = "", { maxChars = SUMMARY_MAX_CHARS, singleSheet = false } = {}) {
  const blocks = splitSheets(text, { singleSheet }).map(({ name, rows }) => sheetSummary(name, rows)).filter(Boolean);
  const out = blocks.join("\n\n");
  return out.length <= maxChars ? out : `${out.slice(0, maxChars)}…`;
}
