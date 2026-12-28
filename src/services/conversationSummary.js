import { callGeminiTextAPI } from "./gemini.js";
import { buildSummaryPrompt } from "../lib/conversationMemory.js";

/**
 * Resume o trecho da conversa que está saindo do contexto, com o mesmo modelo de chat do usuário.
 * Sem ferramentas nem skills: é só uma transformação de texto.
 */
export async function summarizeConversation({ previousSummary, messages, modelChoice, signal }) {
  const result = await callGeminiTextAPI({
    prompt: buildSummaryPrompt(previousSummary, messages),
    history: [],
    files: [],
    modelChoice,
    search: false,
    research: false,
    appTools: null,
    enabledSkills: {},
    signal,
  });
  return result?.text || "";
}
