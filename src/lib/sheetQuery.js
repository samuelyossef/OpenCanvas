// Consulta calculada sobre todas as linhas de uma planilha, sem chamada ao modelo. Só responde quando a
// pergunta nomeia uma coluna numérica, uma operação (total, média, máximo, mínimo, quantos) e, se houver,
// um valor de coluna de texto. Em dúvida, não responde: o modelo segue com o texto e o resumo.

import { cellNumber, splitSheets } from "./spreadsheetSummary.js";

const TIME_OR_CODE = /\b(mes|ano|data|dia|trimestre|semestre|id|codigo|cod|cep|telefone|numero|num)\b/;
const norm = (s) => String(s).normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const wholeWord = (text, term) => new RegExp(`(^|[^a-z0-9])${escapeRe(term)}($|[^a-z0-9])`).test(text);

/** Operação pedida, pela palavra da pergunta. null quando nenhuma. */
export function detectOperation(question = "") {
  const q = norm(question);
  if (/\b(quantos|quantas|quantidade de linhas|numero de)\b/.test(q)) return "count";
  if (/\b(media|em media)\b/.test(q)) return "avg";
  if (/\b(maximo|maior valor|mais alto)\b/.test(q)) return "max";
  if (/\b(minimo|menor valor|mais baixo)\b/.test(q)) return "min";
  if (/\b(total|soma|somatorio|somar)\b/.test(q)) return "sum";
  return null;
}

/**
 * Consulta de uma aba. Retorna { text } com o resultado em uma frase, ou null.
 * `question` é a pergunta do usuário; `rows` são as linhas da aba, com o cabeçalho na primeira.
 */
export function answerSheetQuestion(sheet, question = "") {
  const [header, ...data] = sheet.rows;
  if (!header || data.length === 0) return null;
  const op = detectOperation(question);
  if (!op) return null;
  const q = norm(question);
  const columns = header.map((title, index) => {
    const values = data.map((row) => row[index] ?? "");
    const numbers = values.map(cellNumber);
    const numericCount = numbers.filter((n) => n !== null).length;
    return { title: String(title).trim() || `coluna ${index + 1}`, index, values, numbers, numeric: numericCount >= values.length * 0.9 && numericCount > 0 };
  });

  // Medida: coluna numérica de valor (não tempo nem código) nomeada na pergunta. Contagem não precisa de medida.
  const measure = columns.find((c) => c.numeric && !TIME_OR_CODE.test(norm(c.title)) && wholeWord(q, norm(c.title)));
  if (op !== "count" && !measure) return null;

  // Filtros: valores de colunas de texto (poucos valores distintos) que aparecem inteiros na pergunta.
  const filters = [];
  for (const col of columns.filter((c) => !c.numeric)) {
    const distinct = [...new Set(col.values.map((v) => v.trim()).filter(Boolean))];
    if (distinct.length < 2 || distinct.length > 200) continue;
    for (const value of distinct) {
      if (value.length >= 2 && wholeWord(q, norm(value))) {
        filters.push({ col, value });
        break; // um valor por coluna
      }
    }
  }

  const selected = data.filter((row, i) => filters.every(({ col }) => norm(col.values[i]) === norm(filters.find((f) => f.col === col).value)));
  const scope = filters.map(({ col, value }) => `${col.title} = ${value}`).join(", ") || "todas as linhas";
  if (op === "count") return { text: `Contagem na aba "${sheet.name}" (${scope}): ${selected.length} linhas.` };

  const nums = selected.map((row) => cellNumber(row[measure.index])).filter((n) => n !== null);
  if (nums.length === 0) return null;
  const result = {
    sum: nums.reduce((a, b) => a + b, 0),
    avg: nums.reduce((a, b) => a + b, 0) / nums.length,
    max: Math.max(...nums),
    min: Math.min(...nums),
  }[op];
  const label = { sum: "soma", avg: "média", max: "máximo", min: "mínimo" }[op];
  const shown = Number.isInteger(result) ? String(result) : result.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
  return { text: `${label} de ${measure.title} na aba "${sheet.name}" (${scope}): ${shown} (${nums.length} valores).` };
}

/** Texto com as consultas calculadas para a pergunta, nas abas do texto de planilha. "" quando nenhuma. */
export function sheetQueryNote(text = "", question = "", { singleSheet = false } = {}) {
  const answers = splitSheets(text, { singleSheet })
    .filter((sheet) => sheet.rows.length > 200)
    .map((sheet) => answerSheetQuestion(sheet, question)?.text)
    .filter(Boolean)
    .slice(0, 2);
  return answers.length ? answers.join("\n") : "";
}
