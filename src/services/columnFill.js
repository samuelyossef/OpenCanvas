// Preenchimento de coluna linha a linha com a Decisions API do OpenRouter.
// As funções puras (plano, leitura e escrita da tabela Markdown, veredito) não importam nada de rede,
// então rodam no `node --test`. A chamada de decisão é injetada por quem usa (ColumnFillPanel).

export const DEFAULT_CONFIDENCE_THRESHOLD = 0.5;

/** Separa a regra "Coluna: Opção A/Opção B/..." em nome da coluna e opções. */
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
 * Plano para preencher uma coluna. A pergunta usa o tipo `choice` da Decisions API; as opções
 * recebem chaves neutras (opt_0, opt_1...) e `options` mapeia de volta para o rótulo exibido.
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

/** Veredito de uma célula: abaixo do limiar de confiança, a decisão fica com uma pessoa. */
export function verdictFor(confidence, threshold = DEFAULT_CONFIDENCE_THRESHOLD) {
  return Number(confidence) >= threshold ? "confiável" : "precisa de humano";
}

/**
 * Avalia uma linha. `decide` recebe { state, questions, signal } e devolve { answers, model }
 * (o retorno de openRouterDecisions). Cancelamento propaga como AbortError.
 */
export async function evaluateCell({ state, plan, decide, signal }) {
  let result;
  try {
    result = await decide({ state, questions: plan.questions, signal });
  } catch (err) {
    if (err?.name === "AbortError") throw err;
    throw new Error(`Falha na avaliação: ${err?.message || "erro desconhecido"}`);
  }
  const answer = result?.answers?.value;
  const confidence = Number(answer?.confidence ?? 0);
  const label = answer?.choice ? plan.options[answer.choice] : undefined;
  const value = label ?? "Não classificado";
  return {
    value,
    confidence,
    verdict: label ? verdictFor(confidence, plan.confidenceThreshold) : "precisa de humano",
    model: result?.model,
  };
}

const isTableLine = (line) => line.trim().startsWith("|");

/** Quebra uma linha `| a | b |` em células. */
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
 * Localiza a primeira tabela Markdown (linhas começando com "|") do conteúdo.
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
 * Acrescenta (ou sobrescreve, se o cabeçalho já existir) uma coluna na primeira tabela do conteúdo.
 * `values` segue a ordem das linhas de dados. Texto fora da tabela não muda.
 */
export function addColumn(content, header, values) {
  const table = findTable(content);
  if (!table) throw new Error("Não encontrei uma tabela neste Canvas.");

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
