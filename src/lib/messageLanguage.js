// Language of a person's message, from common words. Used to answer in the language they wrote in.
// Returns "pt", "es", "en", or null when the text does not say (for example, a file with no message).
const WORDS = {
  pt: ["não", "você", "uma", "para", "com", "que", "isso", "são", "então", "por", "favor", "minha", "meu", "está", "obrigado", "também", "qual", "do", "da", "é"],
  es: ["usted", "puedes", "una", "para", "con", "que", "por", "favor", "mi", "está", "gracias", "también", "los", "las", "sí", "cuál", "el", "es", "esto"],
  en: ["the", "and", "is", "you", "this", "what", "how", "can", "please", "with", "of", "to", "my", "thanks", "it"],
};

export function detectMessageLanguage(text) {
  const words = String(text || "").toLowerCase().match(/\p{L}+/gu) || [];
  if (!words.length) return null;
  const scores = Object.fromEntries(Object.entries(WORDS).map(([lang, list]) => [lang, words.filter((w) => list.includes(w)).length]));
  const ranked = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  if (ranked[0][1] === 0 || ranked[0][1] === ranked[1][1]) return null;
  return ranked[0][0];
}

// Text the app writes for a turn with no message of the person; it says nothing about their language.
const PLACEHOLDER_TEXTS = new Set(["Atualizar documento"]);

/**
 * The language to answer in: this message, else the newest message of the person that says a language
 * (skipping placeholders and messages with no clear language), else the newest assistant message.
 * `lists` are chat message lists; messages carry a timestamp, which orders them across lists.
 */
export function languageForReply(text, ...lists) {
  const fromText = detectMessageLanguage(text);
  if (fromText) return fromText;
  // Both lists are merged by time, so a newer message in either list decides.
  const all = lists.flatMap((list) => list || []).sort((a, b) => (a.timestamp ?? 0) - (b.timestamp ?? 0));
  for (const role of ["user", "assistant"]) {
    for (const m of [...all].reverse()) {
      if (m.role !== role || !m.text || PLACEHOLDER_TEXTS.has(m.text)) continue;
      const lang = detectMessageLanguage(m.text);
      if (lang) return lang;
    }
  }
  return null;
}
