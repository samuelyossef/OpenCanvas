import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  fetchCatalog,
  formatContextWindow,
  formatModelPrice,
  isChatCompatible,
  searchModels,
  supportsImageEdit,
  supportsStructured,
} from "../services/openrouterCatalog";
import {
  getOpenRouterPrefs,
  normalizeSlugs,
  resetRouting,
  setFunctionPrefs,
  setRouting,
} from "../config/openrouterPrefs";
import { MAX_FALLBACKS } from "../services/openrouterRouting";

const TABS = [
  { id: "chat", label: "Chat", catalog: "chat" },
  { id: "canvas", label: "Canvas", catalog: "chat" },
  { id: "image", label: "Imagem", catalog: "image" },
  { id: "speech", label: "Voz", catalog: "speech" },
  { id: "decisions", label: "Decisions", catalog: "decisions" },
];

const INPUT =
  "w-full rounded-md border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-900 outline-none focus:border-neutral-400";
const BTN =
  "rounded-md border border-neutral-200 px-2 py-1 text-xs text-neutral-700 hover:bg-neutral-50 disabled:opacity-40";
const LABEL = "block text-xs font-medium text-neutral-700";

const SORT_LABELS = { price: "preço", throughput: "throughput", latency: "latência" };

/** Short summary of what is active in advanced routing. */
function summarizeRouting(routing) {
  const parts = [];
  if (routing.order.length) parts.push(`ordem: ${routing.order.join(" → ")}`);
  else if (routing.sort) parts.push(`ordenar por ${SORT_LABELS[routing.sort] || routing.sort}`);
  if (routing.only.length) parts.push(`só ${routing.only.length} provedor(es)`);
  if (routing.ignore.length) parts.push(`ignorando ${routing.ignore.length}`);
  if (routing.dataCollection === "deny") parts.push("sem coleta de dados");
  if (routing.zdr) parts.push("ZDR");
  if (Object.values(routing.maxPrice || {}).some(Boolean)) parts.push("com teto de preço");
  return parts.length ? parts.join(" · ") : "automático";
}

/** Minimal per-tab filter: only shows models with the output and route the function needs. */
function eligible(tab, model) {
  if (tab === "chat" || tab === "canvas")
    return isChatCompatible(model) || model.outputModalities.length === 0;
  return true;
}

function SaveBadge({ visible }) {
  if (!visible) return null;
  return (
    <span role="status" className="text-[11px] font-medium text-emerald-700">
      Salvo
    </span>
  );
}

/**
 * `refreshToken` changes when a key is saved: the current tab's catalog is forcibly reloaded.
 * Os controles de modelo, fallbacks e roteamento ficam no mesmo componente.
 */
export function OpenRouterRoutingPanel({ refreshToken = 0 }) {
  const [tab, setTab] = useState("chat");
  const [prefs, setPrefs] = useState(getOpenRouterPrefs());
  const [catalogs, setCatalogs] = useState({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [saved, setSaved] = useState(false);
  const savedTimer = useRef(null);

  const tabInfo = TABS.find((t) => t.id === tab);
  const fn = prefs.functions[tab];
  const routing = prefs.routing;
  const isChatLike = tab === "chat" || tab === "canvas";

  useEffect(() => () => clearTimeout(savedTimer.current), []);

  useEffect(() => {
    const kind = tabInfo.catalog;
    if (catalogs[kind]) return;
    setLoading(true);
    setError("");
    fetchCatalog(kind)
      .then((list) => setCatalogs((c) => ({ ...c, [kind]: list })))
      .catch((e) => setError(e.message || "Não foi possível carregar o catálogo."))
      .finally(() => setLoading(false));
  }, [tab]); // eslint-disable-line react-hooks/exhaustive-deps

  // Saving or removing the key changes what the catalog can show: fetch again, without cache.
  const firstRefresh = useRef(true);
  useEffect(() => {
    if (firstRefresh.current) {
      firstRefresh.current = false;
      return;
    }
    const kind = tabInfo.catalog;
    setLoading(true);
    setError("");
    fetchCatalog(kind, { force: true })
      .then((list) => setCatalogs((c) => ({ ...c, [kind]: list })))
      .catch((e) => setError(e.message || "Não foi possível carregar o catálogo."))
      .finally(() => setLoading(false));
  }, [refreshToken]); // eslint-disable-line react-hooks/exhaustive-deps

  const list = catalogs[tabInfo.catalog] || [];
  const results = useMemo(
    () => searchModels(list.filter((m) => eligible(tab, m)), query),
    [list, query, tab]
  );
  const current = list.find((m) => m.id === fn.model);
  const unavailable = list.length > 0 && fn.model && !current;

  const flashSaved = () => {
    setSaved(true);
    clearTimeout(savedTimer.current);
    savedTimer.current = setTimeout(() => setSaved(false), 1800);
  };

  const setFn = (patch) => {
    setFunctionPrefs(tab, patch);
    setPrefs(getOpenRouterPrefs());
    flashSaved();
  };
  const moveFallback = (index, dir) => {
    const next = [...fn.fallbacks];
    const target = index + dir;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    setFn({ fallbacks: next });
  };
  const setRoute = (patch) => {
    setRouting(patch);
    setPrefs(getOpenRouterPrefs());
    flashSaved();
  };

  const speechInfo = current?.speech?.supported_parameters || {};
  const voices = speechInfo.voices || speechInfo.voice?.enum || [];
  const formats = speechInfo.response_format?.enum || speechInfo.formats || ["mp3", "pcm"];

  // Keeps the current model selectable even when search or the cut-off hides it.
  const visibleResults = results.slice(0, 200);
  const options =
    fn.model && !visibleResults.some((m) => m.id === fn.model)
      ? [
          current || { id: fn.model, name: fn.model, missing: true },
          ...visibleResults,
        ].slice(0, 200)
      : visibleResults;
  const priceText = formatModelPrice(current?.pricing);

  return (
    <div className="mt-4 space-y-5">
      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Funções do OpenRouter">
        {TABS.map((t) => {
          const configured = Boolean(prefs.functions[t.id]?.model);
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setTab(t.id);
                setQuery("");
                setStatus("");
              }}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition-colors ${
                active
                  ? "border-neutral-900 bg-neutral-900 text-white"
                  : "border-neutral-200 text-neutral-700 hover:bg-neutral-50"
              }`}
            >
              {configured && (
                <span
                  className={`size-1.5 rounded-full ${active ? "bg-emerald-400" : "bg-emerald-500"}`}
                  aria-hidden="true"
                />
              )}
              {t.label}
              <span className="sr-only">
                {configured ? "(modelo definido)" : "(sem modelo)"}
              </span>
            </button>
          );
        })}
      </div>

      <div>
        <label className="text-xs font-medium text-neutral-700" htmlFor="or-search">
          Buscar modelo
        </label>
        <input
          id="or-search"
          className={`${INPUT} mt-1`}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Nome, ID ou descrição — ex.: claude, flux, kokoro"
        />
        {!loading && !error && list.length > 0 && (
          <p className="mt-1 text-[11px] text-neutral-400">
            {results.length} {results.length === 1 ? "modelo" : "modelos"}
            {query.trim() ? ` para “${query.trim()}”` : " no catálogo"}
          </p>
        )}
        {loading && <p className="mt-1 text-xs text-neutral-500">Carregando catálogo oficial…</p>}
        {error && (
          <p role="alert" className="mt-1 text-xs text-red-700">
            {error}
          </p>
        )}
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <label className="text-xs font-medium text-neutral-700" htmlFor="or-model">
            Modelo principal
          </label>
          <SaveBadge visible={saved} />
        </div>
        {unavailable && (
          <p role="alert" className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">
            “{fn.model}” está indisponível no catálogo. Escolha outro modelo antes da próxima
            chamada.
          </p>
        )}
        <select
          id="or-model"
          className={INPUT}
          value={fn.model || ""}
          onChange={(e) => setFn({ model: e.target.value })}
        >
          <option value="">Escolha um modelo…</option>
          {options.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name} · {m.id}
              {m.missing ? " (indisponível)" : ""}
              {tab === "canvas" && !m.missing && !supportsStructured(m)
                ? " · sem saída estruturada"
                : ""}
            </option>
          ))}
        </select>
        <p className="text-xs text-neutral-500">
          {current
            ? priceText || "Preço no catálogo"
            : fn.model
              ? "Modelo fora do catálogo."
              : "Nenhum modelo escolhido."}
        </p>
        {tab === "image" && current && (
          <p className="text-xs text-neutral-500">
            {supportsImageEdit(current)
              ? "Aceita imagens de referência (edição)."
              : "Só geração: não serve para edição com imagens de referência."}
          </p>
        )}
        {tab === "decisions" && (
          <p className="text-xs text-neutral-500">
            Roda antes da resposta para decidir formato, pesquisa e Canvas. Sem modelo escolhido, a
            Decisions continua no Gemini.
          </p>
        )}
        {tab === "canvas" && current && !supportsStructured(current) && (
          <p className="text-xs text-amber-700">
            Este modelo não anuncia saída estruturada; o Canvas pode falhar com ele.
          </p>
        )}
        {isChatLike && current && !current.supportedParameters.includes("tools") && (
          <p className="text-xs text-amber-700">
            Sem suporte a ferramentas: o chat funciona, mas ferramentas MCP não.
          </p>
        )}
      </div>

      {tab === "speech" && (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className={LABEL}>
            Voz
            <input
              className={`${INPUT} mt-1`}
              list="or-voices"
              value={fn.voice || ""}
              onChange={(e) => setFn({ voice: e.target.value })}
              placeholder="padrão do modelo"
            />
            <datalist id="or-voices">
              {voices.map((v) => (
                <option key={v} value={v} />
              ))}
            </datalist>
            {fn.voice && voices.length > 0 && !voices.includes(fn.voice) && (
              <span className="mt-1 block text-[11px] text-amber-700">
                Voz não listada pelo catálogo; será enviada mesmo assim.
              </span>
            )}
          </label>
          <label className={LABEL}>
            Formato
            <select
              className={`${INPUT} mt-1`}
              value={fn.responseFormat || ""}
              onChange={(e) => setFn({ responseFormat: e.target.value })}
            >
              <option value="">Automático (mp3 quando disponível)</option>
              {formats.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}

      <div className="space-y-3 rounded-lg border border-neutral-100 bg-neutral-50/60 p-4">
        <p className="text-xs font-medium text-neutral-700">Fallbacks (ordem de tentativa)</p>
        {fn.fallbacks.length === 0 && (
          <p className="text-xs text-neutral-500">
            Nenhum fallback. Se o modelo principal falhar, a chamada para aí. Adicione modelos
            dos resultados abaixo.
          </p>
        )}
        <ul className="space-y-1">
          {fn.fallbacks.map((id, i) => (
            <li
              key={id}
              className="flex items-center justify-between gap-2 rounded-md border border-neutral-200 bg-white px-2 py-1 text-xs"
            >
              <span className="truncate text-neutral-700">
                <span className="mr-1.5 text-neutral-400">{i + 1}.</span>
                {id}
              </span>
              <span className="flex shrink-0 gap-1">
                <button
                  type="button"
                  className={BTN}
                  onClick={() => moveFallback(i, -1)}
                  disabled={i === 0}
                  aria-label={`Subir ${id}`}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className={BTN}
                  onClick={() => moveFallback(i, 1)}
                  disabled={i === fn.fallbacks.length - 1}
                  aria-label={`Descer ${id}`}
                >
                  ↓
                </button>
                <button
                  type="button"
                  className={BTN}
                  onClick={() => setFn({ fallbacks: fn.fallbacks.filter((x) => x !== id) })}
                  aria-label={`Remover ${id}`}
                >
                  Remover
                </button>
              </span>
            </li>
          ))}
        </ul>
        <p className="text-[11px] text-neutral-500">
          Um fallback pode mudar o custo. O modelo realmente usado vem na resposta.
        </p>

        <div>
          <p className="text-[11px] font-medium text-neutral-600">
            Adicionar dos resultados{query.trim() ? ` para “${query.trim()}”` : ""}
          </p>
          {fn.fallbacks.length >= MAX_FALLBACKS && (
            <p className="mt-1 text-[11px] text-neutral-500">
              Limite de {MAX_FALLBACKS} fallbacks atingido. Remova um para adicionar outro.
            </p>
          )}
          <ul className="mt-1 max-h-56 divide-y divide-neutral-100 overflow-auto rounded-md border border-neutral-200 bg-white">
            {results.slice(0, 50).map((m) => {
              const added = m.id === fn.model || fn.fallbacks.includes(m.id);
              const price = formatModelPrice(m.pricing);
              const context = formatContextWindow(m.contextLength);
              return (
                <li
                  key={m.id}
                  className="flex items-center justify-between gap-3 px-2.5 py-1.5 text-xs"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-neutral-800">{m.name}</span>
                    <span className="block truncate text-[11px] text-neutral-400">
                      {m.id}
                      {price ? ` · ${price}` : ""}
                      {context ? ` · ${context}` : ""}
                    </span>
                  </span>
                  <button
                    type="button"
                    className={`${BTN} shrink-0`}
                    disabled={added || fn.fallbacks.length >= MAX_FALLBACKS}
                    onClick={() => setFn({ fallbacks: [...fn.fallbacks, m.id] })}
                  >
                    {added ? "Já incluído" : "Adicionar"}
                  </button>
                </li>
              );
            })}
            {!loading && results.length === 0 && (
              <li className="px-2.5 py-3 text-xs text-neutral-500">
                Nenhum modelo encontrado. Ajuste a busca.
              </li>
            )}
          </ul>
        </div>
      </div>

      <details className="rounded-lg border border-neutral-200 bg-white">
        <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 px-4 py-3">
          <span className="text-sm font-medium text-neutral-900">Roteamento avançado</span>
          <span className="text-[11px] text-neutral-500">{summarizeRouting(routing)}</span>
        </summary>
        <div className="space-y-3 border-t border-neutral-100 p-4 text-xs text-neutral-700">
          <p className="text-neutral-500">
            Vale para todas as funções. A ordem de provedores tem precedência sobre a ordenação;
            ao definir ordem, a ordenação é desligada. <code>:nitro</code> e <code>:floor</code>{" "}
            são atalhos de ordenação e podem cobrar mais.
          </p>
          <label className="block">
            Ordenação
            <select
              className={`${INPUT} mt-1`}
              value={routing.sort || ""}
              disabled={routing.order.length > 0}
              onChange={(e) => setRoute({ sort: e.target.value || null })}
            >
              <option value="">Automática</option>
              <option value="price">Preço</option>
              <option value="throughput">Throughput</option>
              <option value="latency">Latência</option>
            </select>
          </label>
          {isChatLike && routing.sort && fn.fallbacks.length > 0 && (
            <label className="block">
              Distribuição entre modelos
              <select
                className={`${INPUT} mt-1`}
                value={routing.partition}
                onChange={(e) => setRoute({ partition: e.target.value })}
              >
                <option value="model">Por modelo (principal primeiro)</option>
                <option value="none">Sem divisão (ordena entre todos)</option>
              </select>
            </label>
          )}
          <label className="block">
            Ordem de provedores (separe por vírgula)
            <input
              className={`${INPUT} mt-1`}
              value={routing.order.join(", ")}
              onChange={(e) =>
                setRoute({
                  order: normalizeSlugs(e.target.value),
                  sort: e.target.value.trim() ? null : routing.sort,
                })
              }
            />
          </label>
          <label className="block">
            Somente estes provedores
            <input
              className={`${INPUT} mt-1`}
              value={routing.only.join(", ")}
              onChange={(e) => setRoute({ only: normalizeSlugs(e.target.value) })}
            />
          </label>
          <label className="block">
            Ignorar estes provedores
            <input
              className={`${INPUT} mt-1`}
              value={routing.ignore.join(", ")}
              onChange={(e) => setRoute({ ignore: normalizeSlugs(e.target.value) })}
            />
          </label>
          <label className="flex items-start gap-2">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={routing.allowFallbacks}
              onChange={(e) => setRoute({ allowFallbacks: e.target.checked })}
            />
            Permitir fallback entre provedores (não remove os modelos de fallback acima)
          </label>
          {isChatLike && (
            <label className="flex items-start gap-2">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={routing.requireParameters}
                onChange={(e) => setRoute({ requireParameters: e.target.checked })}
              />
              Exigir provedores que suportem todos os parâmetros enviados (só Chat e Canvas)
            </label>
          )}
          <label className="block">
            Coleta de dados
            <select
              className={`${INPUT} mt-1`}
              value={routing.dataCollection}
              onChange={(e) => setRoute({ dataCollection: e.target.value })}
            >
              <option value="allow">Permitir</option>
              <option value="deny">Negar</option>
            </select>
          </label>
          <label className="flex items-start gap-2">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={routing.zdr}
              onChange={(e) => setRoute({ zdr: e.target.checked })}
            />
            Somente provedores com retenção zero de dados (ZDR)
          </label>
          {isChatLike && (
            <fieldset className="grid grid-cols-2 gap-2">
              <legend className="mb-1">Preço máximo (vazio = sem limite)</legend>
              {[
                ["prompt", "Entrada"],
                ["completion", "Saída"],
                ["image", "Imagem"],
                ["request", "Por pedido"],
              ].map(([key, label]) => (
                <label key={key} className="block">
                  {label}
                  <input
                    className={`${INPUT} mt-1`}
                    inputMode="decimal"
                    value={routing.maxPrice[key]}
                    onChange={(e) =>
                      setRoute({ maxPrice: { ...routing.maxPrice, [key]: e.target.value } })
                    }
                  />
                </label>
              ))}
            </fieldset>
          )}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              className={BTN}
              onClick={() => {
                resetRouting();
                setPrefs(getOpenRouterPrefs());
                setStatus("Roteamento automático restaurado. Modelos e chaves foram mantidos.");
              }}
            >
              Restaurar roteamento automático
            </button>
            {status && (
              <p role="status" className="text-emerald-700">
                {status}
              </p>
            )}
          </div>
        </div>
      </details>
    </div>
  );
}
