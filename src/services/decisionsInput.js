// Texto de entrada da Decisions API (Gemini e OpenRouter). Pura: roda também no Node.
//
// Só texto vai para a Decisions. Os anexos (PDF e imagens) entram apenas pelo nome, no resumo.
// Mandar o arquivo em `input` fazia o endpoint do Gemini responder 400 para qualquer anexo,
// e o modelo de decisão do OpenRouter também recusa arquivos.
const MAX_EARLIER_CHARS = 300;

export function buildDecisionsText(prompt, attachmentNames = [], earlier = []) {
  const cleanPrompt = String(prompt || "").trim();
  const names = attachmentNames.filter(Boolean);
  const request = names.length
    ? `${cleanPrompt || "Avalie os arquivos anexados."}\n[Arquivos anexados: ${names.join(", ")}]`
    : cleanPrompt;
  // The last two messages of the person give "now as a table" something to refer to.
  const context = earlier.map((text) => String(text || "").trim().slice(0, MAX_EARLIER_CHARS)).filter(Boolean).slice(-2);
  if (!request || !context.length) return request;
  return `Earlier messages from the same person, for context only:\n- ${context.join("\n- ")}\n\nCurrent request:\n${request}`;
}
