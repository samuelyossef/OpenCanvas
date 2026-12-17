import { NO_RESPONSE_TEXT } from "../config/constants.js";

/**
 * Documento que a resposta do modelo traz para o Canvas, ou null quando a resposta
 * não tem conteúdo utilizável (vazia ou o texto genérico de falha). Nesses casos o
 * documento atual não deve ser substituído.
 */
export function canvasDocumentFromReply(text) {
  const doc = String(text ?? "").trim();
  if (!doc || doc === NO_RESPONSE_TEXT) return null;
  return doc;
}
