// Preferência dos apps conectados no chat (Composio). Opt-in: os dados dos apps só vão ao modelo se a pessoa ligar.
// Fica só no localStorage deste navegador.
// The key keeps its first name so an existing opt-in stays on.
const APPS_CHAT_KEY = "espaco-branco:composio-gmail-chat";

export function getAppsChatEnabled() {
  try {
    return window.localStorage.getItem(APPS_CHAT_KEY) === "1";
  } catch {
    return false;
  }
}

export function setAppsChatEnabled(enabled) {
  try {
    if (enabled) window.localStorage.setItem(APPS_CHAT_KEY, "1");
    else window.localStorage.removeItem(APPS_CHAT_KEY);
  } catch {
    /* armazenamento indisponível */
  }
}
