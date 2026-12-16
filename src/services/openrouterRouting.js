// Montagem pura dos campos de roteamento do OpenRouter. Sem imports nem acesso a window: testável no node.

export const DEFAULT_ROUTING = {
  sort: null, // null | "price" | "throughput" | "latency"
  partition: "model", // "model" | "none" (apenas Chat/Canvas com vários modelos)
  order: [],
  only: [],
  ignore: [],
  allowFallbacks: true,
  requireParameters: false,
  dataCollection: "allow", // "allow" | "deny"
  zdr: false,
  maxPrice: { prompt: "", completion: "", image: "", request: "" },
};

/** Normaliza uma lista de slugs: aceita string separada por vírgula ou array, remove vazios e duplicados. */
export function normalizeSlugs(value) {
  const list = Array.isArray(value) ? value : String(value || "").split(",");
  return [...new Set(list.map((s) => String(s).trim()).filter(Boolean))];
}

/** Lista de modelos únicos para o campo `models`: principal primeiro, depois fallbacks. */
export function buildModelFields(prefs) {
  const model = prefs.model;
  const fallbacks = [...new Set((prefs.fallbacks || []).filter((id) => id && id !== model))];
  return fallbacks.length ? { model, models: [model, ...fallbacks] } : { model };
}

/** Objeto `provider` das requisições. `chat` = Chat Completions (Chat e Canvas). */
export function buildProvider(routing, { chat = false, models = [] } = {}) {
  const provider = {};
  if (routing.order?.length) {
    provider.order = normalizeSlugs(routing.order);
  } else if (routing.sort) {
    // Partição "none" só faz sentido com vários modelos no array `models`.
    provider.sort =
      routing.partition === "none" && chat && models.length > 1
        ? { by: routing.sort, partition: "none" }
        : routing.sort;
  }
  const only = normalizeSlugs(routing.only || []);
  const ignore = normalizeSlugs(routing.ignore || []);
  if (only.length) provider.only = only;
  if (ignore.length) provider.ignore = ignore;
  provider.allow_fallbacks = routing.allowFallbacks !== false;
  if (chat && routing.requireParameters) provider.require_parameters = true;
  if (routing.dataCollection === "deny") provider.data_collection = "deny";
  if (routing.zdr) provider.zdr = true;
  if (chat) {
    const maxPrice = {};
    for (const key of ["prompt", "completion", "image", "request"]) {
      const value = Number(routing.maxPrice?.[key]);
      if (routing.maxPrice?.[key] !== "" && routing.maxPrice?.[key] != null && Number.isFinite(value) && value >= 0) {
        maxPrice[key] = value;
      }
    }
    if (Object.keys(maxPrice).length) provider.max_price = maxPrice;
  }
  return provider;
}
