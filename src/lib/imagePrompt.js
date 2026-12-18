// Prompt used for image requests. The providers reject an empty prompt (HTTP 400),
// so an image sent without text gets a default that matches whether it has input images.

const DEFAULT_IMAGE_PROMPT = "Crie uma imagem minimalista de estética limpa e editorial.";
const DEFAULT_EDIT_PROMPT = "Gere uma versão melhorada desta imagem, mantendo o sujeito e a composição.";

export function resolveImagePrompt(prompt, hasInputImages) {
  const clean = String(prompt || "").trim();
  if (clean) return clean;
  return hasInputImages ? DEFAULT_EDIT_PROMPT : DEFAULT_IMAGE_PROMPT;
}
