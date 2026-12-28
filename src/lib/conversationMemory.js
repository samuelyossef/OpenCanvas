/**
 * Memória da conversa: o que o modelo recebe de um chat longo.
 *
 * As mensagens completas continuam salvas no localStorage (o chat volta igual ao reabrir).
 * Aqui decidimos o que vai ao modelo a cada turno:
 * - o trecho mais recente, dentro de um limite de caracteres;
 * - um resumo compactado do que ficou para trás, gerado quando o trecho recente estoura o limite.
 *
 * Funções puras: a chamada ao modelo para resumir entra de fora (injetada em prepareChatMemory).
 */

/** Máximo de mensagens que podem entrar no histórico enviado ao modelo. */
export const CONTEXT_MAX_TURNS = 40;
/** Orçamento de caracteres do trecho bruto enviado junto com o resumo. */
export const RAW_CONTEXT_CHARS = 16000;
/** Cada mensagem entra com no máximo esse tamanho; o restante é cortado com aviso. */
export const MESSAGE_CHAR_CAP = 4000;
/** Limite do texto enviado de uma vez para resumir. O restante é resumido nos turnos seguintes. */
export const SUMMARY_INPUT_CHARS = 24000;

const TRUNCATED_MARK = "\n[…trecho cortado para caber no contexto]";

/** Só mensagens de texto de usuário e assistente entram na memória. */
function usableMessages(messages) {
  return (messages || []).filter(
    (m) => m && (m.role === "user" || m.role === "assistant") && typeof m.text === "string" && m.text.trim() !== ""
  );
}

export function capMessageText(text) {
  if (text.length <= MESSAGE_CHAR_CAP) return text;
  return text.slice(0, MESSAGE_CHAR_CAP) + TRUNCATED_MARK;
}

/**
 * Divide o histórico em: o que já está coberto pelo resumo, o que ainda vai ao modelo na íntegra
 * e o que precisa ser resumido antes de sair do contexto.
 *
 * @param {Array} messages histórico do chat, em ordem (sem a mensagem que está sendo enviada)
 * @param {{text: string, upToMessageId: string}|null} summary resumo salvo no chat
 */
export function planChatContext(messages, summary = null, rawBudget = RAW_CONTEXT_CHARS) {
  const usable = usableMessages(messages);

  let coveredEnd = 0;
  let previousSummary = null;
  if (summary?.text && summary.upToMessageId) {
    const idx = usable.findIndex((m) => m.id === summary.upToMessageId);
    if (idx !== -1) {
      coveredEnd = idx + 1;
      previousSummary = summary.text;
    }
  }

  const uncovered = usable.slice(coveredEnd);

  // Anda de trás para frente enquanto o orçamento couber; o que sobra vira resumo.
  const kept = [];
  let chars = 0;
  for (let i = uncovered.length - 1; i >= 0 && kept.length < CONTEXT_MAX_TURNS; i -= 1) {
    const text = capMessageText(uncovered[i].text);
    if (kept.length > 0 && chars + text.length > rawBudget) break;
    kept.unshift({ id: uncovered[i].id, role: uncovered[i].role, text });
    chars += text.length;
  }

  // O histórico enviado precisa começar com a mensagem do usuário: o Gemini nativo recusa começar com "model".
  // Mensagens do assistente que sobrarem no começo vão para o resumo, em vez de sumir.
  while (kept.length > 0 && kept[0].role !== "user") kept.shift();

  const toSummarize = uncovered.slice(0, uncovered.length - kept.length);

  return {
    previousSummary,
    toSummarize,
    history: kept,
  };
}

/** Pega do início do trecho a parte que cabe no limite de envio de resumo (sempre ao menos uma mensagem). */
export function takeSummaryChunk(messages, maxChars = SUMMARY_INPUT_CHARS) {
  const chunk = [];
  let chars = 0;
  for (const m of messages) {
    const size = capMessageText(m.text).length;
    if (chunk.length > 0 && chars + size > maxChars) break;
    chunk.push(m);
    chars += size;
  }
  return chunk;
}

/** Texto que o modelo lê antes da conversa, quando há resumo. */
export function formatSummaryForPrompt(summaryText) {
  return [
    "[Resumo da conversa anterior, gerado para manter o contexto. Use-o como memória do que já foi dito e decidido.]",
    summaryText.trim(),
    "[Fim do resumo]",
  ].join("\n");
}

/** Pedido enviado ao modelo para resumir o trecho que está saindo do contexto. */
export function buildSummaryPrompt(previousSummary, messages) {
  const transcript = messages
    .map((m) => `${m.role === "assistant" ? "Assistente" : "Usuário"}: ${capMessageText(m.text)}`)
    .join("\n\n");

  const parts = [
    "Resuma a conversa abaixo para que quem continuar o assunto saiba o que já foi dito.",
    "Preserve: fatos, nomes, números, datas, decisões, preferências do usuário, tarefas em aberto e arquivos citados.",
    "Escreva na língua em que a conversa está. Seja objetivo, em tópicos curtos. Não invente nada que não esteja no texto.",
  ];
  if (previousSummary) {
    parts.push("", "Resumo anterior (atualize-o com o trecho novo, sem repetir o que já está):", previousSummary);
  }
  parts.push("", "Trecho novo a incorporar:", transcript);
  return parts.join("\n");
}

/**
 * Monta a memória que vai ao modelo para um turno.
 * Se houver trecho para resumir, chama `summarize` e devolve o novo resumo para salvar no chat.
 * Se a chamada falhar, segue sem o resumo novo: o trecho não coberto volta a ser tentado no próximo turno.
 *
 * @param {object} args
 * @param {Array} args.messages histórico do chat antes do turno
 * @param {object|null} args.summary resumo salvo no chat
 * @param {(input: {previousSummary: string|null, messages: Array}) => Promise<string>} args.summarize
 * @returns {Promise<{history: Array, summary: string|null, newSummary: object|null}>}
 */
export async function prepareChatMemory({ messages, summary = null, summarize, rawBudget = RAW_CONTEXT_CHARS }) {
  const plan = planChatContext(messages, summary, rawBudget);
  const fallbackSummary = plan.previousSummary;

  if (plan.toSummarize.length === 0) {
    return { history: plan.history, summary: fallbackSummary, newSummary: null };
  }

  const chunk = takeSummaryChunk(plan.toSummarize);
  try {
    const text = (await summarize({ previousSummary: plan.previousSummary, messages: chunk }))?.trim();
    if (!text) {
      return { history: plan.history, summary: fallbackSummary, newSummary: null };
    }
    const last = chunk[chunk.length - 1];
    // Sem id não há como marcar até onde o resumo vai; melhor não salvar do que resumir a mesma coisa a cada turno.
    if (!last.id) return { history: plan.history, summary: text, newSummary: null };
    const newSummary = { text, upToMessageId: last.id, updatedAt: Date.now() };
    return { history: plan.history, summary: text, newSummary };
  } catch {
    return { history: plan.history, summary: fallbackSummary, newSummary: null };
  }
}
