// Escolha inicial dos seletores do composer (chat principal e Canvas), a partir das preferências salvas.
// Fica sem dependências de navegador para poder ser testada com node --test.
import { CHAT_MODELS, NANO_BANANA_MODELS } from "./constants.js";

export function pickChatModel(id) {
  return CHAT_MODELS.some((m) => m.id === id) ? id : CHAT_MODELS[0].id;
}

export function pickImageModel(id) {
  return NANO_BANANA_MODELS.some((m) => m.id === id) ? id : NANO_BANANA_MODELS[0].id;
}

/**
 * Provedor salvo, modelo de texto e modelo de imagem que o composer deve mostrar.
 * OpenRouter só vale com chave salva; sem chave, o modelo mostrado é o do Gemini (como o envio faz).
 */
export function composerDefaults({
  provider,
  hasOpenRouterKey,
  orChatModel,
  hasNvidiaKey = false,
  nvidiaChatModel = "",
  geminiChatModel,
  geminiImageModel,
}) {
  const useOr = provider === "openrouter" && Boolean(hasOpenRouterKey);
  const useNvidia = provider === "nvidia" && Boolean(hasNvidiaKey);
  return {
    provider,
    model: useNvidia ? nvidiaChatModel || "" : useOr ? orChatModel || "" : pickChatModel(geminiChatModel),
    imageModel: pickImageModel(geminiImageModel),
  };
}
