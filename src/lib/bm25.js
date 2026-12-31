// BM25 keyword index over document chunks. Pure JavaScript, no API calls and no cost.
// Built for Portuguese and English text; accents are removed so "decisão" matches "decisao".

// Words in the accent-free form, because tokenize() removes accents before it checks this list.
const STOPWORDS = new Set([
  "a", "o", "as", "os", "um", "uma", "uns", "umas", "de", "da", "do", "das", "dos", "e", "em", "no", "na", "nos", "nas",
  "por", "para", "com", "que", "se", "ao", "aos", "como", "mais", "mas", "ou", "sua", "seu", "suas", "seus", "ser",
  "esse", "essa", "esses", "essas", "este", "esta", "estes", "estas", "isso", "isto", "aquele", "aquela",
  "ele", "ela", "eles", "elas", "meu", "minha", "meus", "minhas", "nao", "sim", "ja", "so", "ate", "sobre",
  "entre", "pelo", "pela", "pelos", "pelas", "quais", "qual", "quanto", "quanta", "quantos", "quantas", "quando", "onde",
  "muito", "muita", "muitos", "muitas", "foi", "sao", "esta", "tem", "ter", "ha",
  "the", "and", "of", "to", "in", "is", "are", "be", "was", "were", "for", "on", "with", "a", "an", "it", "this",
  "that", "these", "those", "at", "by", "from", "as", "or", "not", "do", "does", "did", "has", "have", "had",
  "he", "she", "they", "we", "you", "i", "his", "her", "its", "our", "your", "their", "if", "then", "than", "there",
  "about", "can", "will", "also", "what", "which", "who", "where", "when", "how",
]);

/**
 * Light plural reduction for Portuguese and English, so "contratos" matches "contrato" and "acoes" matches "acao".
 * It is not a full stemmer: words that are not plurals ("status", "lapis", "class") are left alone where possible.
 */
export function stemPlural(token) {
  if (token.length < 4) return token;
  if (token.endsWith("oes")) return `${token.slice(0, -3)}ao`;
  if (token.endsWith("ies")) return `${token.slice(0, -3)}y`;
  if (token.endsWith("ais")) return `${token.slice(0, -3)}al`;
  if (token.endsWith("s") && !/(ss|us|is)$/.test(token)) return token.slice(0, -1);
  return token;
}

/** Lowercased, accent-free word tokens without stopwords, plurals reduced to one form. */
export function tokenize(text) {
  return String(text ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length > 1 && !STOPWORDS.has(token))
    .map(stemPlural)
    .filter((token) => !STOPWORDS.has(token));
}

function termCounts(tokens) {
  const counts = new Map();
  for (const token of tokens) counts.set(token, (counts.get(token) ?? 0) + 1);
  return counts;
}

/**
 * Builds the index. `chunks` are objects with `id` and `text` (see ragChunks.js).
 * Returns a plain object, so it can be stored as JSON in IndexedDB.
 */
export function buildBm25Index(chunks, { k1 = 1.5, b = 0.75 } = {}) {
  const docs = (Array.isArray(chunks) ? chunks : []).map((chunk) => {
    const tokens = tokenize(chunk.text);
    return { id: chunk.id, length: tokens.length, tf: Object.fromEntries(termCounts(tokens)) };
  });
  const df = {};
  for (const doc of docs) {
    for (const term of Object.keys(doc.tf)) df[term] = (df[term] ?? 0) + 1;
  }
  const totalLength = docs.reduce((sum, doc) => sum + doc.length, 0);
  return {
    k1,
    b,
    n: docs.length,
    avgLength: docs.length ? totalLength / docs.length : 0,
    df,
    docs,
    chunks: Object.fromEntries((Array.isArray(chunks) ? chunks : []).map((chunk) => [chunk.id, chunk])),
  };
}

/** Top `k` chunks for `query`, best first. Chunks with no matching term are left out. */
export function searchBm25(index, query, k = 20) {
  if (!index || index.n === 0) return [];
  const terms = [...new Set(tokenize(query))];
  if (terms.length === 0) return [];

  const scored = [];
  for (const doc of index.docs) {
    let score = 0;
    for (const term of terms) {
      const tf = doc.tf[term];
      if (!tf) continue;
      const df = index.df[term];
      const idf = Math.log(1 + (index.n - df + 0.5) / (df + 0.5));
      const norm = tf + index.k1 * (1 - index.b + (index.b * doc.length) / (index.avgLength || 1));
      score += idf * ((tf * (index.k1 + 1)) / norm);
    }
    if (score > 0) scored.push({ chunk: index.chunks[doc.id], score });
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, k);
}
