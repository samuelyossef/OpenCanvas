// Texto de entrada da Decisions API (Gemini e OpenRouter). Pura: roda também no Node.
//
// Só texto vai para a Decisions. Os anexos (PDF e imagens) entram apenas pelo nome, no resumo.
// Mandar o arquivo em `input` fazia o endpoint do Gemini responder 400 para qualquer anexo,
// e o modelo de decisão do OpenRouter também recusa arquivos.
export function buildDecisionsText(prompt, attachmentNames = []) {
  const cleanPrompt = String(prompt || "").trim();
  const names = attachmentNames.filter(Boolean);
  if (!names.length) return cleanPrompt;
  return `${cleanPrompt || "Avalie os arquivos anexados."}\n[Arquivos anexados: ${names.join(", ")}]`;
}
