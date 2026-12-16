// Catálogos oficiais do OpenRouter, buscados na hora (sem lista fixa no código).
// Cada aba usa o catálogo que descreve a rota dela. Respostas ficam em cache por sessão.
const BASE = "https://openrouter.ai/api/v1";
const CATALOG_URLS = {
  chat: `${BASE}/models?output_modalities=text`,
  decisions: `${BASE}/models?output_modalities=decisions`,
  image: `${BASE}/images/models`,
  speech: `${BASE}/audio/speech/models`,
  all: `${BASE}/models?output_modalities=all`,
};

const cache = new Map();

/** Normaliza um item do catálogo para o formato da interface. Campos ausentes viram null. */
export function normalizeModel(raw) {
  const arch = raw.architecture || {};
  const outputs = raw.output_modalities || arch.output_modalities || [];
  const inputs = raw.input_modalities || arch.input_modalities || [];
  const pricing = raw.pricing || {};
  return {
    id: raw.id || raw.slug || "",
    name: raw.name || raw.id || raw.slug || "",
    description: raw.description || "",
    contextLength: raw.context_length ?? raw.contextLength ?? null,
    inputModalities: inputs,
    outputModalities: outputs.map((o) => (typeof o === "string" ? o : o.type)).filter(Boolean),
    supportedParameters: raw.supported_parameters || [],
    pricing,
    // Descritores de voz/formatos ficam em output_modalities[type=speech].
    speech: Array.isArray(outputs) ? outputs.find((o) => o && o.type === "speech") || null : null,
  };
}

export async function fetchCatalog(kind, { signal, force = false } = {}) {
  if (!CATALOG_URLS[kind]) throw new Error(`Catálogo desconhecido: ${kind}`);
  if (!force && cache.has(kind)) return cache.get(kind);
  const res = await fetch(CATALOG_URLS[kind], { signal });
  if (!res.ok) throw new Error(`Não foi possível carregar o catálogo (${res.status}).`);
  const json = await res.json();
  const list = (json.data || []).map(normalizeModel).filter((m) => m.id);
  cache.set(kind, list);
  return list;
}

/** Filtra por nome, ID ou descrição. */
export function searchModels(list, query) {
  const q = String(query || "").trim().toLowerCase();
  if (!q) return list;
  return list.filter((m) => [m.id, m.name, m.description].some((v) => String(v).toLowerCase().includes(q)));
}

const priceFormatter = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * Converte o preço por token do catálogo em algo legível por milhão de tokens.
 * Retorna null quando não há preço utilizável e "Preço variável" para valores negativos.
 */
export function formatModelPrice(pricing) {
  if (!pricing) return null;
  const toMillions = (value) => {
    const n = Number(value);
    if (!Number.isFinite(n)) return null;
    return n > 0 ? n * 1e6 : null;
  };
  const prompt = toMillions(pricing.prompt);
  const completion = toMillions(pricing.completion);
  if (prompt == null && completion == null) {
    return pricing.prompt != null || pricing.completion != null ? "Preço variável" : null;
  }
  const amount = (value) => `US$ ${priceFormatter.format(value)}`;
  if (prompt != null && completion != null && Math.abs(prompt - completion) < 0.005) {
    return `${amount(prompt)} /1M (entrada e saída)`;
  }
  const parts = [];
  if (prompt != null) parts.push(`Entrada ${amount(prompt)} /1M`);
  if (completion != null) parts.push(`Saída ${amount(completion)} /1M`);
  return parts.join(" · ");
}

/** Para Chat: exige saída de texto. Para Canvas: prefere saída estruturada quando anunciada. */
export function isChatCompatible(m) {
  return m.outputModalities.includes("text");
}
export function supportsStructured(m) {
  return m.supportedParameters.includes("structured_outputs");
}
/** Para imagem: edição só quando o modelo declara referências de entrada. */
export function supportsImageEdit(m) {
  return m.supportedParameters.includes("input_references") || m.inputModalities.includes("image");
}
