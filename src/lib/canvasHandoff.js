/**
 * Levar a conversa do chat normal para o chat do Canvas.
 *
 * Ao abrir uma resposta no Canvas, as mensagens do chat normal são copiadas para o chat do Canvas,
 * para que o assistente do Canvas continue o mesmo raciocínio e os mesmos pedidos.
 * Cada cópia guarda o id da mensagem original (sourceId), então abrir de novo não duplica nada.
 *
 * Funções puras: nada aqui fala com o React ou com o armazenamento.
 */

/** Só mensagens de texto de usuário e assistente são levadas. */
function isCarryable(message) {
  return (
    Boolean(message) &&
    (message.role === "user" || message.role === "assistant") &&
    typeof message.text === "string" &&
    message.text.trim() !== ""
  );
}

/**
 * Converte mensagens do chat normal para o formato do chat do Canvas, deixando de fora
 * as que já foram copiadas (`copiedSourceIds`).
 */
export function chatMessagesForCanvas(messages, copiedSourceIds = new Set()) {
  return (messages || [])
    .filter((m) => isCarryable(m) && !copiedSourceIds.has(m.id))
    .map((m) => ({
      id: `cmsg-h-${m.id}`,
      role: m.role,
      text: m.text,
      timestamp: m.timestamp || Date.now(),
      sourceId: m.id,
    }));
}

/**
 * Junta a conversa do chat normal ao chat do Canvas, sem repetir o que já foi copiado.
 * Devolve a lista nova e quantas mensagens entraram.
 */
export function mergeChatIntoCanvas(canvasMessages, chatMessages) {
  const current = canvasMessages || [];
  const copied = new Set(current.map((m) => m.sourceId).filter(Boolean));
  const fresh = chatMessagesForCanvas(chatMessages, copied);
  return { messages: [...current, ...fresh], added: fresh.length };
}
