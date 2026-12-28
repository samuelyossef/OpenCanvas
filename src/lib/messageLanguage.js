// Language of a person's message, from common words. Used to answer in the language they wrote in.
// Returns "pt", "es", "en", or null when the text does not say (for example, a file with no message).
const WORDS = {
  pt: ["não", "você", "uma", "para", "com", "que", "isso", "são", "então", "por", "favor", "minha", "meu", "está", "obrigado", "também", "qual", "do", "da", "é"],
  es: ["usted", "puedes", "una", "para", "con", "que", "por", "favor", "mi", "está", "gracias", "también", "los", "las", "sí", "cuál", "el", "es"],
  en: ["the", "and", "is", "you", "this", "what", "how", "can", "please", "with", "of", "to", "my", "thanks"],
};

export function detectMessageLanguage(text) {
  const words = String(text || "").toLowerCase().match(/\p{L}+/gu) || [];
  if (!words.length) return null;
  const scores = Object.fromEntries(Object.entries(WORDS).map(([lang, list]) => [lang, words.filter((w) => list.includes(w)).length]));
  const ranked = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  if (ranked[0][1] === 0 || ranked[0][1] === ranked[1][1]) return null;
  return ranked[0][0];
}

/** The language to answer in: this message, else the last message of the person in the chat. */
export function languageForReply(text, messages = []) {
  const fromText = detectMessageLanguage(text);
  if (fromText) return fromText;
  const lastUser = [...messages].reverse().find((m) => m.role === "user" && m.text);
  return lastUser ? detectMessageLanguage(lastUser.text) : null;
}
