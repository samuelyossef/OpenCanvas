import { t } from "../i18n/index.js";
import { readChoice } from "../lib/decisionAnswers.js";
// Fills a column row by row with the OpenRouter Decisions API.
// The pure functions (plan, reading and writing the Markdown table, verdict) import nothing network-related,
// so they run under `node --test`. The decision call is injected by the caller (ColumnFillPanel).

export const DEFAULT_CONFIDENCE_THRESHOLD = 0.5;

/** Splits the rule "Column: Option A/Option B/..." into the column name and options. */
export function parseRule(rule = "") {
  const text = String(rule).trim();
  const colon = text.indexOf(":");
  const columnName = (colon === -1 ? text : text.slice(0, colon)).trim() || "Valor";
  const labels =
    colon === -1
      ? []
      : text
          .slice(colon + 1)
          .split("/")
          .map((label) => label.trim())
          .filter(Boolean);
  return { columnName, labels };
}

/**
 * Plan to fill a column. The question uses the `choice` type of the Decisions API; the options
 * get neutral keys (opt_0, opt_1...) and `options` maps back to the displayed label.
 */
export function createPlan(rule) {
  const { columnName, labels } = parseRule(rule);
  if (labels.length < 2) {
    throw new Error(
      'Informe pelo menos duas opções depois dos dois pontos, separadas por "/" (ex.: Urgência: Baixa/Média/Alta).'
    );
  }
  const options = Object.fromEntries(labels.map((label, index) => [`opt_${index}`, label]));
  const criteria = Object.fromEntries(
    Object.entries(options).map(([key, label]) => [key, `Classificar como "${label}".`])
  );
  return {
    rule,
    columnName,
    options,
    questions: {
      value: {
        type: "choice",
        instructions: `Classifique esta linha segundo a regra: ${rule}`,
        criteria,
      },
    },
    confidenceThreshold: DEFAULT_CONFIDENCE_THRESHOLD,
  };
}

/** Verdict for a cell: below the confidence threshold, the decision is left to a person. */
export function verdictFor(confidence, threshold = DEFAULT_CONFIDENCE_THRESHOLD) {
  return Number(confidence) >= threshold ? "confiável" : "precisa de humano";
}

/**
 * Evaluates a row. `decide` receives { state, questions, signal } and returns { answers, model }
 * (the result of decide). Cancelamento propaga como AbortError.
 */
export async function evaluateCell({ state, plan, decide, signal }) {
  let result;
  try {
    result = await decide({ state, questions: plan.questions, signal });
  } catch (err) {
    if (err?.name === "AbortError") throw err;
    throw new Error(t("svc.evalFailed", { msg: err?.message || t("svc.unknownError") }), { cause: err });
  }
  const answer = readChoice(result?.answers?.value);
  const confidence = answer?.confidence ?? 0;
  const label = answer ? plan.options[answer.choice] : undefined;
  const value = label ?? t("svc.unclassified");
  return {
    value,
    confidence,
    verdict: label ? verdictFor(confidence, plan.confidenceThreshold) : "precisa de humano",
    model: result?.model,
  };
}

const isTableLine = (line) => line.trim().startsWith("|");

/** Splits a line `| a | b |` into cells. */
export function splitRow(line) {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());
}

const isSeparatorRow = (cells) => cells.length > 0 && cells.every((cell) => /^:?-+:?$/.test(cell));

/**
 * Finds the first Markdown table (lines starting with "|") in the content.
 * Devolve índices de início/fim (fim exclusivo), cabeçalho e linhas de dados.
 */
export function findTable(content) {
  const lines = String(content ?? "").split("\n");
  const start = lines.findIndex(isTableLine);
  if (start === -1) return null;
  let end = start;
  while (end < lines.length && isTableLine(lines[end])) end += 1;

  const block = lines.slice(start, end).map(splitRow);
  const headers = block[0];
  const bodyStart = block[1] && isSeparatorRow(block[1]) ? 2 : 1;
  return { start, end, headers, rows: block.slice(bodyStart) };
}

const escapeCell = (value) => String(value ?? "").replace(/\|/g, "\\|").replace(/\s*\n\s*/g, " ");
const formatRow = (cells) => `| ${cells.map(escapeCell).join(" | ")} |`;

/**
 * Appends (or overwrites, if the header already exists) a column in the first table of the content.
 * `values` follows the order of the data rows. Text outside the table does not change.
 */
export function addColumn(content, header, values) {
  const table = findTable(content);
  if (!table) throw new Error(t("svc.noTable"));

  const headers = [...table.headers];
  let column = headers.indexOf(header);
  if (column === -1) {
    headers.push(header);
    column = headers.length - 1;
  }

  const rows = table.rows.map((row, index) => {
    const cells = Array.from({ length: headers.length }, (_, c) => row[c] ?? "");
    if (index < values.length) cells[column] = values[index];
    return cells;
  });

  const rebuilt = [
    formatRow(headers),
    formatRow(headers.map(() => "---")),
    ...rows.map(formatRow),
  ];
  const lines = String(content).split("\n");
  lines.splice(table.start, table.end - table.start, ...rebuilt);
  return lines.join("\n");
}
