// Decides when a chat message is basic (a short question or greeting that needs no agent and no extra reasoning).
// Basic messages skip the on-demand skills and the thinking budget. Anything specific keeps the full path.

const MAX_BASIC_CHARS = 160;
const MAX_BASIC_WORDS = 25;

// Words that signal a task: writing, analysis, code, comparison, research, structured output.
const TASK_SIGNAL =
  /\b(analis[ea]r?|an[aá]lise|relat[oó]rio|estrat[eé]gia|arquitetura|c[oó]digo|algoritmo|comparativ[oa]|compar[ea]r?|detalhad[oa]|detalhe|profund[oa]|tese|ensaio|jur[ií]dic[oa]|financeir[oa]|plano|planeje|planejar|crie|criar|escreva|escrever|gere|gerar|monte|montar|pesquis[ea]r?|busque|buscar|passo a passo|tabela|gr[aá]fico|script|implement[ea]r?|corrig[ea]r?|debug|resuma|resumir|traduza|traduzir|lista de)\b/i;

/**
 * True when the message is a basic chat turn: no files, no search, research, image or Canvas,
 * no link, short, and without task words.
 */
export function isBasicRequest({
  prompt = "",
  files = [],
  search = false,
  research = false,
  imageMode = false,
  isIncrementalEdit = false,
  hasSystemInstruction = false,
} = {}) {
  if (files.length > 0 || search || research || imageMode || isIncrementalEdit || hasSystemInstruction) return false;
  const text = String(prompt || "").trim();
  if (!text) return false;
  if (text.length > MAX_BASIC_CHARS) return false;
  if (text.split(/\s+/).length > MAX_BASIC_WORDS) return false;
  if (/https?:\/\/|```|www\./i.test(text)) return false;
  return !TASK_SIGNAL.test(text);
}

/**
 * Thinking settings sent to the model.
 * Basic turns use the lowest thinking level and do not ask for the thoughts back.
 */
export function buildThinkingConfig({ basic = false, thinkingLevel = "LOW" } = {}) {
  if (basic) return { thinkingLevel: "MINIMAL", includeThoughts: false };
  return { thinkingLevel, includeThoughts: true };
}
