import { callGeminiTextAPI } from "./gemini.js";
import { buildSummaryPrompt } from "../lib/conversationMemory.js";
import { NO_AGENT_SKILLS } from "../config/agents.js";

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
    enabledSkills: NO_AGENT_SKILLS,
    signal,
  });
  return result?.text || "";
}
