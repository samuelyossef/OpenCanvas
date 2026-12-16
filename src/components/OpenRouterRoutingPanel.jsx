import React, { useEffect, useMemo, useState } from "react";
import { fetchCatalog, isChatCompatible, searchModels, supportsStructured, supportsImageEdit } from "../services/openrouterCatalog";
import {
  getOpenRouterPrefs,
  normalizeSlugs,
  resetRouting,
  setFunctionPrefs,
  setRouting,
} from "../config/openrouterPrefs";

const TABS = [
  { id: "chat", label: "Chat", catalog: "chat" },
  { id: "canvas", label: "Canvas", catalog: "chat" },
  { id: "image", label: "Imagem", catalog: "image" },
  { id: "speech", label: "Voz", catalog: "speech" },
  { id: "decisions", label: "Decisions", catalog: "decisions" },
];

const INPUT = "w-full rounded-md border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-900 outline-none focus:border-neutral-400";
const BTN = "rounded-md border border-neutral-200 px-2 py-1 text-xs text-neutral-700 hover:bg-neutral-50 disabled:opacity-40";

function price(model) {
  const p = model.pricing || {};
  if (p.prompt == null && p.completion == null) return "preço no catálogo";
  return `in ${p.prompt ?? "?"} · out ${p.completion ?? "?"} por token`;
}

/** Filtro mínimo por aba: só mostra modelos com a saída e a rota da função. */
function eligible(tab, model) {
  if (tab === "chat" || tab === "canvas") return isChatCompatible(model) || model.outputModalities.length === 0;
  if (tab === "image") return true;
  return true;
}

export function OpenRouterRoutingPanel() {
  const [tab, setTab] = useState("chat");
  const [prefs, setPrefs] = useState(getOpenRouterPrefs());
  const [catalogs, setCatalogs] = useState({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");

  const tabInfo = TABS.find((t) => t.id === tab);
  const fn = prefs.functions[tab];
  const routing = prefs.routing;
  const isChatLike = tab === "chat" || tab === "canvas";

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

  const list = catalogs[tabInfo.catalog] || [];
  const results = useMemo(() => searchModels(list.filter((m) => eligible(tab, m)), query), [list, query, tab]);
  const current = list.find((m) => m.id === fn.model);
  const unavailable = list.length > 0 && fn.model && !current;

  const update = (patch) => setPrefs(getOpenRouterPrefs());
  const setFn = (patch) => {
    setFunctionPrefs(tab, patch);
    setPrefs(getOpenRouterPrefs());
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
  };

  const speechInfo = current?.speech?.supported_parameters || {};
  const voices = speechInfo.voices || speechInfo.voice?.enum || [];
  const formats = speechInfo.response_format?.enum || speechInfo.formats || ["mp3", "pcm"];

  return (
    <div className="mt-4 space-y-4">
      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Funções do OpenRouter">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => {
              setTab(t.id);
              setQuery("");
              setStatus("");
            }}
            className={`rounded-full border px-3 py-1 text-xs ${tab === t.id ? "border-neutral-900 bg-neutral-900 text-white" : "border-neutral-200 text-neutral-700"}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="space-y-2">
        <label className="text-xs font-medium text-neutral-700" htmlFor="or-search">
          Buscar por nome, ID ou descrição
        </label>
        <input id="or-search" className={INPUT} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="ex.: claude, flux, kokoro" />
        {loading && <p className="text-xs text-neutral-500">Carregando catálogo oficial…</p>}
        {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
      </div>

      <div className="space-y-2">
        <p className="text-xs font-medium text-neutral-700">Modelo principal</p>
        {unavailable && (
          <p role="alert" className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">
            "{fn.model}" está indisponível no catálogo. Escolha outro modelo antes da próxima chamada.
          </p>
        )}
        <p className="text-xs text-neutral-500">{current ? `${current.name} · ${price(current)}` : fn.model || "Nenhum modelo escolhido."}</p>
        <select className={INPUT} value={fn.model || ""} onChange={(e) => setFn({ model: e.target.value })}>
          <option value="">Escolha um modelo…</option>
          {!current && fn.model && <option value={fn.model}>{fn.model} (indisponível)</option>}
          {results.slice(0, 200).map((m) => (
            <option key={m.id} value={m.id}>
              {m.name} · {m.id}
              {tab === "canvas" && !supportsStructured(m) ? " · sem saída estruturada" : ""}
            </option>
          ))}
        </select>
        {tab === "image" && current && (
          <p className="text-xs text-neutral-500">
            {supportsImageEdit(current) ? "Aceita imagens de referência (edição)." : "Só geração: não serve para edição com imagens de referência."}
          </p>
        )}
        {tab === "canvas" && current && !supportsStructured(current) && (
          <p className="text-xs text-amber-700">Este modelo não anuncia saída estruturada; o Canvas pode falhar com ele.</p>
        )}
        {isChatLike && current && !current.supportedParameters.includes("tools") && (
          <p className="text-xs text-amber-700">Sem suporte a ferramentas: o chat funciona, mas ferramentas MCP não.</p>
        )}
      </div>

      {tab === "speech" && (
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="text-xs text-neutral-700">
            Voz
            <input className={`${INPUT} mt-1`} list="or-voices" value={fn.voice || ""} onChange={(e) => setFn({ voice: e.target.value })} placeholder="padrão do modelo" />
            <datalist id="or-voices">{voices.map((v) => <option key={v} value={v} />)}</datalist>
            {fn.voice && voices.length > 0 && !voices.includes(fn.voice) && (
              <span className="mt-1 block text-[11px] text-amber-700">Voz não listada pelo catálogo; será enviada mesmo assim.</span>
            )}
          </label>
          <label className="text-xs text-neutral-700">
            Formato
            <select className={`${INPUT} mt-1`} value={fn.responseFormat || ""} onChange={(e) => setFn({ responseFormat: e.target.value })}>
              <option value="">Automático (mp3 quando disponível)</option>
              {formats.map((f) => <option key={f} value={f}>{f}</option>)}
            </select>
          </label>
        </div>
      )}

      <div className="space-y-2">
        <p className="text-xs font-medium text-neutral-700">Fallbacks (ordem de tentativa)</p>
        {fn.fallbacks.length === 0 && <p className="text-xs text-neutral-500">Nenhum fallback. Adicione modelos dos resultados abaixo.</p>}
        <ul className="space-y-1">
          {fn.fallbacks.map((id, i) => (
            <li key={id} className="flex items-center justify-between gap-2 rounded-md border border-neutral-200 px-2 py-1 text-xs">
              <span className="truncate">{i + 1}. {id}</span>
              <span className="flex gap-1">
                <button className={BTN} onClick={() => moveFallback(i, -1)} disabled={i === 0} aria-label={`Subir ${id}`}>↑</button>
                <button className={BTN} onClick={() => moveFallback(i, 1)} disabled={i === fn.fallbacks.length - 1} aria-label={`Descer ${id}`}>↓</button>
                <button className={BTN} onClick={() => setFn({ fallbacks: fn.fallbacks.filter((x) => x !== id) })} aria-label={`Remover ${id}`}>Remover</button>
              </span>
            </li>
          ))}
        </ul>
        <p className="text-[11px] text-neutral-500">
          Um fallback de modelo pode mudar o custo. O modelo realmente usado vem na resposta.
        </p>
        <ul className="max-h-56 space-y-1 overflow-auto">
          {results.slice(0, 50).map((m) => (
            <li key={m.id} className="flex items-center justify-between gap-2 text-xs">
              <span className="truncate text-neutral-700">{m.name} <span className="text-neutral-400">{m.id}</span></span>
              <button
                className={BTN}
                disabled={m.id === fn.model || fn.fallbacks.includes(m.id)}
                onClick={() => setFn({ fallbacks: [...fn.fallbacks, m.id] })}
              >
                Adicionar
              </button>
            </li>
          ))}
        </ul>
      </div>

      <details className="rounded-md border border-neutral-200 p-3" open>
        <summary className="cursor-pointer text-sm font-medium text-neutral-900">Roteamento de provedores</summary>
        <div className="mt-3 space-y-3 text-xs text-neutral-700">
          <p className="text-neutral-500">
            Vale para todas as funções. Ordem (order) tem precedência sobre a ordenação (sort); por isso, ao definir ordem, a ordenação é desligada.
            :nitro e :floor são atalhos de ordenação e podem cobrar mais.
          </p>
          <label className="block">
            Ordenação
            <select className={`${INPUT} mt-1`} value={routing.sort || ""} disabled={routing.order.length > 0} onChange={(e) => setRoute({ sort: e.target.value || null })}>
              <option value="">Automática</option>
              <option value="price">Preço</option>
              <option value="throughput">Throughput</option>
              <option value="latency">Latência</option>
            </select>
          </label>
          {isChatLike && routing.sort && (
            <label className="block">
              Partição com vários modelos
              <select className={`${INPUT} mt-1`} value={routing.partition} onChange={(e) => setRoute({ partition: e.target.value })}>
                <option value="model">Por modelo (principal primeiro)</option>
                <option value="none">Sem partição (ordena entre todos)</option>
              </select>
            </label>
          )}
          <label className="block">
            Ordem de provedores (separe por vírgula)
            <input className={`${INPUT} mt-1`} value={routing.order.join(", ")} onChange={(e) => setRoute({ order: normalizeSlugs(e.target.value), sort: e.target.value.trim() ? null : routing.sort })} />
          </label>
          <label className="block">
            Somente estes provedores
            <input className={`${INPUT} mt-1`} value={routing.only.join(", ")} onChange={(e) => setRoute({ only: normalizeSlugs(e.target.value) })} />
          </label>
          <label className="block">
            Ignorar estes provedores
            <input className={`${INPUT} mt-1`} value={routing.ignore.join(", ")} onChange={(e) => setRoute({ ignore: normalizeSlugs(e.target.value) })} />
          </label>
          <label className="flex items-start gap-2">
            <input type="checkbox" checked={routing.allowFallbacks} onChange={(e) => setRoute({ allowFallbacks: e.target.checked })} />
            Permitir fallback entre provedores (não remove os modelos de fallback acima)
          </label>
          {isChatLike && (
            <label className="flex items-start gap-2">
              <input type="checkbox" checked={routing.requireParameters} onChange={(e) => setRoute({ requireParameters: e.target.checked })} />
              Exigir provedores que suportem todos os parâmetros enviados (só Chat e Canvas)
            </label>
          )}
          <label className="block">
            Coleta de dados
            <select className={`${INPUT} mt-1`} value={routing.dataCollection} onChange={(e) => setRoute({ dataCollection: e.target.value })}>
              <option value="allow">Permitir</option>
              <option value="deny">Negar</option>
            </select>
          </label>
          <label className="flex items-start gap-2">
            <input type="checkbox" checked={routing.zdr} onChange={(e) => setRoute({ zdr: e.target.checked })} />
            Somente provedores com retenção zero de dados (ZDR)
          </label>
          {isChatLike && (
            <fieldset className="grid grid-cols-2 gap-2">
              <legend className="mb-1">Preço máximo (vazio = sem limite)</legend>
              {["prompt", "completion", "image", "request"].map((key) => (
                <label key={key} className="block">
                  {key}
                  <input
                    className={`${INPUT} mt-1`}
                    inputMode="decimal"
                    value={routing.maxPrice[key]}
                    onChange={(e) => setRoute({ maxPrice: { ...routing.maxPrice, [key]: e.target.value } })}
                  />
                </label>
              ))}
            </fieldset>
          )}
          <button className={BTN} onClick={() => { resetRouting(); setPrefs(getOpenRouterPrefs()); setStatus("Roteamento automático restaurado. Modelos e chaves foram mantidos."); }}>
            Restaurar roteamento automático
          </button>
          {status && <p role="status" className="text-emerald-700">{status}</p>}
        </div>
      </details>
    </div>
  );
}
