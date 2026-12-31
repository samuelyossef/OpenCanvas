import { callGeminiTextAPI } from "./gemini.js";
import { buildRewritePrompt } from "../lib/ragRewrite.js";

/**
 * Search words for a follow-up question whose words found nothing in the attached document. Uses the chat's own
 * model, like the conversation summary: no tools, no skills, one short text reply. Returns the raw text; the
 * caller cleans it (cleanSearchTerms).
 */
export async function rewriteDocumentQuestion({ question, recentQuestions = [], sample = "", modelChoice, signal }) {
  const result = await callGeminiTextAPI({
    prompt: buildRewritePrompt({ question, recentQuestions, sample }),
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
