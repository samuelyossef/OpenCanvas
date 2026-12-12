// Chave da API Gemini informada pelo próprio usuário (BYOK).
// Fica apenas no localStorage do navegador dele. Nunca vai para o código ou o build.
const API_KEY_STORAGE = "espaco-branco:gemini-api-key";

export function getGeminiApiKey() {
  try {
    return window.localStorage.getItem(API_KEY_STORAGE) || "";
  } catch {
    return "";
  }
}

export function setGeminiApiKey(value) {
  try {
    const clean = String(value || "").trim();
    if (clean) window.localStorage.setItem(API_KEY_STORAGE, clean);
    else window.localStorage.removeItem(API_KEY_STORAGE);
  } catch {
    /* armazenamento indisponível (modo privado, por exemplo) */
  }
}

/** Headers para as chamadas à API Gemini. Usa header, não ?key= na URL, para a chave não aparecer em logs. */
export function geminiHeaders() {
  const key = getGeminiApiKey();
  if (!key) {
    throw new Error("Cadastre sua chave da API Gemini em Configurações para usar o espaço.branco.");
  }
  return { "Content-Type": "application/json", "x-goog-api-key": key };
}
