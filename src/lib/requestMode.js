// Decides when a chat message needs a task: the agent skills and the extra thinking only run then.
// Thinking is off by default, in every provider and model (Auto included). Basic messages (greetings, short
// questions) skip skills and thinking entirely.

const MAX_BASIC_CHARS = 400;

// Words that signal a task: writing, analysis, code, comparison, research, structured output.
const TASK_SIGNAL =
  /\b(analis[ea]r?|an[aá]lise|relat[oó]rio|estrat[eé]gia|arquitetura|c[oó]digo|algoritmo|comparativ[oa]|compar[ea]r?|detalhad[oa]|detalhe|profund[oa]|tese|ensaio|jur[ií]dic[oa]|financeir[oa]|plano|planeje|planejar|crie|criar|escreva|escrever|gere|gerar|monte|montar|pesquis[ea]r?|busque|buscar|passo a passo|tabela|gr[aá]fico|script|implement[ea]r?|corrig[ea]r?|debug|resuma|resumir|traduza|traduzir|lista de)\b/i;

/**
 * True when the message needs a task: search, research, image, Canvas, a link, a long message,
 * task words, a request that one of the skills covers, or a Decisions complexity of 2 or more.
 * Only then do skills and thinking run.
 */
export function needsTask({
  prompt = "",
  search = false,
  research = false,
  imageMode = false,
  isIncrementalEdit = false,
  hasSystemInstruction = false,
  hasIntentSkill = false,
  decisionComplexity = 0,
} = {}) {
  // A file alone is not a task: summaries and simple questions about it run without reasoning.
  if (search || research || imageMode || isIncrementalEdit || hasSystemInstruction || hasIntentSkill) return true;
  const text = String(prompt || "").trim();
  if (text.length > MAX_BASIC_CHARS) return true;
  if (/https?:\/\/|```|www\./i.test(text)) return true;
  if (TASK_SIGNAL.test(text)) return true;
  return Number(decisionComplexity) >= 2;
}

/** True for a basic chat turn: no task needed, so no skills and no extra thinking. */
export function isBasicRequest(args = {}) {
  return !needsTask(args);
}

/**
 * Thinking settings sent to the model.
 * Off by default: the lowest level, with no thoughts returned. On only for a task that needs it.
 */
export function buildThinkingConfig({ enabled = false, thinkingLevel = "LOW" } = {}) {
  if (!enabled) return { thinkingLevel: "MINIMAL", includeThoughts: false };
  return { thinkingLevel, includeThoughts: true };
}

// Deep Research calls that only plan or search. The synthesis is not here: it keeps the model's own level.
const LIGHT_REASONING_ROLES = new Set(["planner", "worker"]);

/**
 * Reasoning level for a call. In Auto, the planner and the search workers of Deep Research use LOW, so they
 * think less; the synthesis and any model the user picked keep the level they had.
 */
export function thinkingLevelForRole({ modelChoice = "Auto", researchRole = null, thinkingLevel = "LOW" } = {}) {
  if (modelChoice === "Auto" && LIGHT_REASONING_ROLES.has(researchRole)) return "LOW";
  return thinkingLevel;
}

// Words that point at a connected app. Generic words ("mensagem", "tarefa") stay out on purpose.
const APP_SIGNAL =
  /\b(gmail|e-?mails?|inbox|caixa de entrada|agenda|calend[aá]rio|calendar|reuni[aã]o|reuni[oõ]es|meetings?|github|gitlab|issues?|pull requests?|reposit[oó]rios?|repos?|slack|notion|google drive|trello|asana|linear|jira|hubspot|discord|outlook)\b/i;

/** True when the message asks for something in a connected app. */
export function isAppRequest(prompt = "") {
  return APP_SIGNAL.test(String(prompt));
}

/**
 * A step that shows a tool or agent actually used: an agent skill, or a call to a connected app (Composio).
 * Model routing, the reasoning text and the Decisions analysis are not tool use.
 */
export function isToolUseStep(step = {}) {
  if (step?.type === "skill") return true;
  const text = String(step?.title ?? step?.label ?? "");
  return text.startsWith("Apps conectados (Composio):");
}
