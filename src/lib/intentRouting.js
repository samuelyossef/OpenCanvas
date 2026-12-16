// Decide quando um pedido vira geração de imagem (Nano Banana) ou resposta no chat.
// Gráficos, tabelas e visualizações de números são elementos do chat (DataChartBlockView
// e DataTableBlockView), nunca imagem. Imagem só quando o usuário pede imagem, ilustração,
// foto ou arte, ou aciona o botão Imagem.

// Pedidos de dados visuais: gráfico (de pizza, barras, linha etc. entram por "gráfico"), tabela,
// diagrama de dados, planilha. "pizza" e "barras" sozinhos não contam: "desenhe uma pizza" é imagem.
const DATA_VISUAL_REQUEST =
  /\b(gr[aá]fico|gr[aá]ficos|grafico|graficos|chart|charts|tabela|tabelas|diagrama de dados|visualiza[cç][aã]o de (dados|n[uú]meros)|planilha|em (barras|pizza|linhas?|[aá]rea)|(barras|pizza) com (dados|valores|n[uú]meros))\b/i;

// Sinais de imagem de verdade: imagem, ilustração, foto, arte, pintura, retrato, logo.
const EXPLICIT_IMAGE_REQUEST =
  /\b(imagem|imagens|ilustra[cç][aã]o|ilustra\w*|foto|fotos|fotografia|arte|pintura|retrato|logo|quadro)\b/i;

// Verbos de criação de imagem já usados pelo app. "desenhe" sozinho não basta: "desenhe um gráfico" é gráfico.
const LOCAL_IMAGE_VERBS =
  /\b(gere uma imagem|crie uma imagem|desenhe|ilustre|fa[cç]a uma foto|gera uma imagem|(crie|crio|gere|fa[cç]a|faz) uma ilustra[cç][aã]o)\b/i;

/** Pedido sobre dados que se responde com gráfico ou tabela do chat. */
export function isDataVisualRequest(text = "") {
  return DATA_VISUAL_REQUEST.test(String(text || ""));
}

/** Pedido que claramente quer uma imagem, mesmo que também cite dados. */
export function isExplicitImageRequest(text = "") {
  return EXPLICIT_IMAGE_REQUEST.test(String(text || ""));
}

/**
 * Regra final de roteamento para imagem.
 * - Botão Imagem sempre gera imagem.
 * - Pedido de gráfico/tabela sem palavras de imagem fica no chat, mesmo que a
 *   Decisions API ou um verbo como "desenhe" sugira imagem.
 * - Caso contrário, segue a Decisions (intent image com confiança) ou as regras locais.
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

  if (decisionIntent === "image" && intentConfidence >= 0.78 && !research && !search) return true;

  return !hasImageFile && LOCAL_IMAGE_VERBS.test(text);
}
