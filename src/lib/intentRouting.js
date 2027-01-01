import { ROUTING_THRESHOLDS } from "./decisionAnswers.js";

// Decides when a request becomes image generation (Nano Banana) or a chat reply.
// Gráficos, tabelas e visualizações de números são elementos do chat (DataChartBlockView
// and DataTableBlockView), never an image. An image only when the user asks for an image, illustration,
// foto ou arte, ou aciona o botão Imagem.

// Visual data requests: chart (pie, bar, line, etc. come in via "gráfico"), table,
// data diagram, spreadsheet. "pizza" and "barras" alone do not count: "desenhe uma pizza" is an image.
const DATA_VISUAL_REQUEST =
  /\b(gr[aá]fico|gr[aá]ficos|grafico|graficos|chart|charts|tabela|tabelas|diagrama de dados|visualiza[cç][aã]o de (dados|n[uú]meros)|planilha|em (barras|pizza|linhas?|[aá]rea)|(barras|pizza) com (dados|valores|n[uú]meros))\b/i;

// Sinais de imagem de verdade: imagem, ilustração, foto, arte, pintura, retrato, logo.
const EXPLICIT_IMAGE_REQUEST =
  /\b(imagem|imagens|ilustra[cç][aã]o|ilustra\w*|foto|fotos|fotografia|arte|pintura|retrato|logo|quadro)\b/i;

// Image-creation verbs already used by the app. "desenhe" alone is not enough: "desenhe um gráfico" is a chart.
const LOCAL_IMAGE_VERBS =
  /\b(gere uma imagem|crie uma imagem|desenhe|ilustre|fa[cç]a uma foto|gera uma imagem|(crie|crio|gere|fa[cç]a|faz) uma ilustra[cç][aã]o)\b/i;

/** Request about data answered with a chart or table in the chat. */
export function isDataVisualRequest(text = "") {
  return DATA_VISUAL_REQUEST.test(String(text || ""));
}

/** Request that clearly wants an image, even if it also mentions data. */
export function isExplicitImageRequest(text = "") {
  return EXPLICIT_IMAGE_REQUEST.test(String(text || ""));
}

/**
 * Final routing rule for images.
 * - Botão Imagem sempre gera imagem.
 * - A chart/table request without image words stays in the chat, even if the
 *   Decisions API ou um verbo como "desenhe" sugira imagem.
 * - Otherwise, follows Decisions (intent image with confidence) or the local rules.
 */
export function shouldGenerateImage({
  promptText = "",
  imageMode = false,
  decisionIntent = null,
  intentConfidence = 0,
  hasImageFile = false,
  research = false,
  search = false,
}) {
  if (imageMode) return true;

  const text = String(promptText || "");
  if (isDataVisualRequest(text) && !isExplicitImageRequest(text)) return false;

  if (decisionIntent === "image" && intentConfidence >= ROUTING_THRESHOLDS.image && !research && !search) return true;

  return !hasImageFile && LOCAL_IMAGE_VERBS.test(text);
}
