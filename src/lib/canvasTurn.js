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
  if (!payload) {
    // JSON malformado (aspas soltas, corte no meio): nunca mostra o JSON cru no chat e nunca toca no documento.
    if (looksLikeCanvasJson(raw)) return { chat: salvageResposta(raw), document: null };
    return { chat: raw, document: null };
  }

  const chat = typeof payload.resposta === "string" ? payload.resposta.trim() : "";
  const documentText = typeof payload.documento === "string" ? payload.documento.trim() : "";
  // O modelo às vezes escreve "null" como texto; isso também significa "sem alteração".
  const document = documentText && documentText.toLowerCase() !== "null" ? documentText : null;
  return { chat, document };
}

/**
 * True when the reply was meant to be the Canvas JSON but cannot be read. A plain text reply is not broken:
 * it goes to the chat as it is. The app asks the model once more in this case.
 */
export function isBrokenCanvasReply(text) {
  const raw = String(text ?? "").trim();
  if (!raw || raw === NO_RESPONSE_TEXT) return false;
  return looksLikeCanvasJson(raw) && !readJsonObject(raw);
}

function looksLikeCanvasJson(raw) {
  return /^(```(?:json)?\s*)?\{/i.test(raw) || /"resposta"\s*:/.test(raw);
}

// Tenta recuperar só a mensagem do chat de um JSON quebrado. O documento não é recuperado:
// com o JSON inválido não dá para saber onde ele termina.
function salvageResposta(raw) {
  const match = raw.match(/"resposta"\s*:\s*"((?:[^"\\]|\\.)*)"/);
  if (!match) return "";
  try {
    return JSON.parse(`"${match[1]}"`).trim();
  } catch {
    return "";
  }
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
