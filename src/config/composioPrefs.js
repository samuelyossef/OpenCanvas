// Preferência do Gmail no chat (Composio). Opt-in: o conteúdo do e-mail só vai ao modelo se a pessoa ligar.
// Fica só no localStorage deste navegador.
const GMAIL_CHAT_KEY = "espaco-branco:composio-gmail-chat";

export function getGmailChatEnabled() {
  try {
    return window.localStorage.getItem(GMAIL_CHAT_KEY) === "1";
  } catch {
    return false;
  }
}

export function setGmailChatEnabled(enabled) {
  try {
    if (enabled) window.localStorage.setItem(GMAIL_CHAT_KEY, "1");
    else window.localStorage.removeItem(GMAIL_CHAT_KEY);
  } catch {
    /* armazenamento indisponível */
  }
}
