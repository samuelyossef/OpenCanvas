// Gráficos no chat só aparecem quando o usuário pede um, ou quando o contexto pede:
// um arquivo de dados (JSON, XML) para analisar. Resumos, síntese e perguntas gerais ficam em texto.
// Planilhas (xlsx, ods, csv, tsv) no chat normal são respondidas em texto breve; o gráfico fica no Canvas.
import { isWorkbookFile } from "./canvasWorkbook.js";
import { parseChartFence } from "./dataParsers.js";

const CHART_REQUEST =
  /\b(gr[aá]fico|gr[aá]ficos|grafico|graficos|chart|charts|graph|graphs|plot|plots|plotting|pie chart|bar chart|line chart|visuali[sz]e|visuali[sz]ation|visualiza[cç][aã]o de (dados|n[uú]meros)|em (barras|pizza|linhas?|[aá]rea)|(barras|pizza) com (dados|valores|n[uú]meros))\b/i;

const SUMMARY_REQUEST =
  /\b(resum\w*|sintetiz\w*|sumari\w*|summar\w*|overview|panorama|em poucas palavras|em (at[eé] )?\w+ linhas)\b/i;

// Dados tabulares que não são planilha: podem virar gráfico quando há análise para fazer.
const TABULAR_DATA_EXTENSIONS = ["json", "xml"];

/** Mensagem que o próprio usuário escreveu pede gráfico ou visualização de dados. */
export function isChartRequest(text = "") {
  return CHART_REQUEST.test(String(text || ""));
}

/** Pedido de resumo ou síntese, ou só anexo sem pergunta. */
export function isSummaryRequest(text = "") {
  const value = String(text || "").trim();
  return !value || SUMMARY_REQUEST.test(value);
}

function extensionOf(file) {
  const name = String(file?.name || "").toLowerCase();
  const dot = name.lastIndexOf(".");
  return dot === -1 ? "" : name.slice(dot + 1);
}

/**
 * Decide se a resposta do chat normal pode conter gráfico.
 * - Pedido explícito de gráfico: sim.
 * - Análise profunda de dados (skill deep_data_analysis): sim, mesmo com planilha.
 * - Planilha anexada (inclui csv e tsv): não; o usuário a abre no Canvas.
 * - Dados JSON ou XML anexados, com pergunta de análise (não resumo): sim.
 * - Qualquer outro caso: não.
 */
export function allowsChartInChat({ promptText = "", files = [], deepAnalysis = false } = {}) {
  if (deepAnalysis || isChartRequest(promptText)) return true;
  const list = Array.from(files || []);
  if (list.some((file) => isWorkbookFile(file))) return false;
  const attachesTabularData = list.some((file) => TABULAR_DATA_EXTENSIONS.includes(extensionOf(file)));
  return attachesTabularData && !isSummaryRequest(promptText);
}

/** Instrução enviada ao modelo quando o gráfico não é permitido nesta resposta. */
export const CHART_NOT_ALLOWED_RULE =
  "[Gráfico não solicitado] Não inclua bloco chart nesta resposta: o usuário não pediu gráfico. Responda em texto ou em tabela Markdown, se ajudar.";

/**
 * Remove os blocos ```chart (ou ```json com formato de gráfico) de um texto.
 * Blocos de código comuns e JSON que não é gráfico ficam como estão.
 */
export function removeChartBlocks(text = "") {
  const lines = String(text || "").split("\n");
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const fence = lines[i].match(/^\s*```\s*([\w-]*)\s*$/);
    if (fence) {
      let j = i + 1;
      while (j < lines.length && !/^\s*```\s*$/.test(lines[j])) j += 1;
      if (j < lines.length) {
        const lang = fence[1].toLowerCase();
        const isChart =
          (lang === "chart" || lang === "json") && Boolean(parseChartFence(lang, lines.slice(i + 1, j).join("\n")));
        if (!isChart) out.push(...lines.slice(i, j + 1));
        i = j + 1;
        continue;
      }
    }
    out.push(lines[i]);
    i += 1;
  }
  return out.join("\n");
}
