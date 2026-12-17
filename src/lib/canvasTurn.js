import { NO_RESPONSE_TEXT } from "../config/constants.js";

/**
 * Separa a resposta do modelo no chat do Canvas em duas partes:
 * - chat: o que aparece na conversa (perguntas, confirmações, explicações);
 * - document: o texto que substitui o documento, ou null quando nada deve mudar.
 *
 * A resposta esperada é um JSON {"resposta": "...", "documento": "..." | null}.
 * Se o JSON não puder ser lido, a resposta inteira vai para o chat e o documento
 * fica como está: texto solto nunca substitui o documento.
 */
export function parseCanvasReply(text) {
  const raw = String(text ?? "").trim();
  if (!raw || raw === NO_RESPONSE_TEXT) return { chat: raw || NO_RESPONSE_TEXT, document: null };

  const payload = readJsonObject(raw);
  if (!payload) return { chat: raw, document: null };

  const chat = typeof payload.resposta === "string" ? payload.resposta.trim() : "";
  const document = typeof payload.documento === "string" ? payload.documento.trim() : "";
  return { chat, document: document || null };
}

function readJsonObject(raw) {
  const unfenced = raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  for (const candidate of [unfenced, sliceBetweenBraces(unfenced)]) {
    if (!candidate) continue;
    try {
      const value = JSON.parse(candidate);
      if (value && typeof value === "object" && !Array.isArray(value)) return value;
    } catch {
      /* tenta o próximo candidato */
    }
  }
  return null;
}

function sliceBetweenBraces(s) {
  const start = s.indexOf("{");
  const end = s.lastIndexOf("}");
  return start !== -1 && end > start ? s.slice(start, end + 1) : "";
}
