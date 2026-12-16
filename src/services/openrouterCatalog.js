// Catálogos oficiais do OpenRouter, buscados na hora (sem lista fixa no código).
// Cada aba usa o catálogo que descreve a rota dela. Respostas ficam em cache por sessão (memória).
const BASE = "https://openrouter.ai/api/v1";
const CATALOG_URLS = {
  chat: `${BASE}/models?output_modalities=text`,
  decisions: `${BASE}/models?output_modalities=decisions`,
  image: `${BASE}/images/models`,
  speech: `${BASE}/audio/speech/models`,
  all: `${BASE}/models?output_modalities=all`,
};

const cache = new Map();

function asPlainObject(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

function asString(value) {
  return typeof value === "string" ? value : "";
}

function asArray(value) {
  return Array.isArray(value) ? value : [];
}

// Aceita descritores como string ("text") ou objeto ({ type: "text", ... }).
function modalityName(descriptor) {
  if (typeof descriptor === "string") return descriptor;
  if (descriptor && typeof descriptor === "object" && !Array.isArray(descriptor)) {
    return asString(descriptor.type);
  }
  return "";
}

// supported_parameters pode vir como ["tools"] ou como objetos tipados ({ type|name|id }).
function parameterName(descriptor) {
  if (typeof descriptor === "string") return descriptor;
  if (descriptor && typeof descriptor === "object" && !Array.isArray(descriptor)) {
    return asString(descriptor.type) || asString(descriptor.name) || asString(descriptor.id);
  }
  return "";
}

function uniqueStrings(values) {
  const seen = new Set();
  const out = [];
  for (const value of values) {
    const clean = asString(value).trim();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
  }
  return out;
}

// Descritores de voz/formato em output_modalities[speech]: { voice: { values: [...] }, response_format: { values: [...] } }
function descriptorValues(source) {
  if (!source) return [];
  if (Array.isArray(source)) return uniqueStrings(source.map(String));
  const values = asPlainObject(source).values;
  return Array.isArray(values) ? uniqueStrings(values.map(String)) : [];
}

/** Normaliza um item do catálogo para o formato da interface. Campos ausentes viram null. */
export function normalizeModel(raw) {
  const source = asPlainObject(raw);
  const arch = asPlainObject(source.architecture);
  const outputsRaw = asArray(source.output_modalities ?? arch.output_modalities);
  const inputsRaw = asArray(source.input_modalities ?? arch.input_modalities);
  const pricing = asPlainObject(source.pricing);
  const outputModalities = uniqueStrings(outputsRaw.map(modalityName));
  const inputModalities = uniqueStrings(inputsRaw.map(modalityName));
  const supportedParameters = uniqueStrings(asArray(source.supported_parameters).map(parameterName));
  const speechDescriptor = outputsRaw.find(
    (o) => o && typeof o === "object" && !Array.isArray(o) && o.type === "speech",
  ) || null;
  const id = asString(source.id) || asString(source.slug);
  return {
    id,
    name: asString(source.name) || id,
    description: asString(source.description),
    contextLength: source.context_length ?? source.contextLength ?? null,
    inputModalities,
    outputModalities,
    supportedParameters,
    pricing,
    // Descritores de voz/formatos ficam em output_modalities[type=speech].
    speech: speechDescriptor
      ? {
          voiceValues: descriptorValues(speechDescriptor.voice),
          responseFormatValues: descriptorValues(speechDescriptor.response_format),
        }
      : null,
  };
}

function bearerHeaders(apiKey) {
  const key = asString(apiKey).trim();
  return key ? { Authorization: `Bearer ${key}` } : undefined;
}

/**
 * Busca um catálogo. Cache em memória por sessão, com metadados de carregamento
 * (`loadedAt` ISO) visíveis no array devolvido. A chave, se fornecida, só viaja
 * no header Authorization — nunca na URL nem no cache.
 */
export async function fetchCatalog(kind, { signal, force = false, apiKey } = {}) {
  const url = CATALOG_URLS[kind];
  if (!url) throw new Error(`Catálogo desconhecido: ${kind}`);
  if (!force && cache.has(kind)) return cache.get(kind).list;
  const res = await fetch(url, { signal, headers: bearerHeaders(apiKey) });
  if (!res.ok) throw new Error(`Não foi possível carregar o catálogo (${res.status}).`);
  const json = await res.json();
  const data = asArray(asPlainObject(json).data);
  const list = data.map(normalizeModel).filter((m) => m.id);
  const loadedAt = new Date().toISOString();
  list.loadedAt = loadedAt;
  cache.set(kind, { list, loadedAt });
  return list;
}

/** Busca os catálogos principais em paralelo (completo + dedicados de imagem e voz). */
export async function fetchAllCatalogs({ signal, force = false, apiKey } = {}) {
  const [all, image, speech] = await Promise.all(
    ["all", "image", "speech"].map((kind) => fetchCatalog(kind, { signal, force, apiKey })),
  );
  return { all, image, speech };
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

/** Janela de contexto em tokens, legível (ex.: "128K tokens"). Vazio se o catálogo não informar. */
/** Opções do seletor de Chat: só modelos que geram texto, com a janela de contexto como nota. */
export function chatComposerOptions(list) {
  return (Array.isArray(list) ? list : []).filter(isChatCompatible).map((m) => ({
    id: m.id,
    name: m.name || m.id,
    note: formatContextWindow(m.contextLength),
  }));
}

export function formatContextWindow(contextLength) {
  const n = Number(contextLength);
  if (!Number.isFinite(n) || n <= 0) return "";
  if (n >= 1_000_000) return `${+(n / 1_000_000).toFixed(1)}M tokens`;
  if (n >= 1_000) return `${Math.round(n / 1_000)}K tokens`;
  return `${n} tokens`;
}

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

// Compatibilidade de voz/formato: sem restrição declarada no modelo, aceita qualquer valor.
function supportsDeclared(values, wanted) {
  if (!wanted) return true;
  if (!values || values.length === 0) return true;
  return values.includes(String(wanted));
}

/** O modelo fala (output speech) e cobre a voz pedida, quando o catálogo declara as vozes suportadas. */
export function supportsVoice(m, voice) {
  if (!m?.outputModalities?.includes("speech")) return false;
  return supportsDeclared(m?.speech?.voiceValues, voice);
}
/** O modelo fala (output speech) e cobre o formato pedido, quando o catálogo declara os formatos. */
export function supportsResponseFormat(m, format) {
  if (!m?.outputModalities?.includes("speech")) return false;
  return supportsDeclared(m?.speech?.responseFormatValues, format);
}
