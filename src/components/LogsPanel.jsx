import { t } from "../i18n";
import { useLanguage } from "../i18n/useLanguage.js";
import { useEffect, useMemo, useState } from "react";
import { ChevronDown, Copy, Download, Search, Trash2 } from "lucide-react";

import {
  LOG_CATEGORIES,
  LOG_LIMIT,
  clearLogEvents,
  filterLogEvents,
  formatLogsAsJson,
  formatLogsAsText,
  getLogEvents,
  isLogEnabled,
  logFileName,
  setLogEnabled,
  subscribeLogs,
} from "../lib/activityLog.js";
import { cn } from "../lib/utils";

const LEVEL_LABELS = { all: "Todos os níveis", info: "Info", warn: "Aviso", error: "Erro" };
const CATEGORY_LABELS = {
  all: "Todas as funções",
  chat: "Chat",
  imagem: "Imagem",
  decisions: "Decisions",
  preencher: "Preencher coluna",
  anexo: "Anexos",
  canvas: "Canvas",
  voz: "Voz",
  app: "App",
};
const LEVEL_STYLES = {
  info: "bg-neutral-100 text-neutral-700",
  warn: "bg-amber-100 text-amber-800",
  error: "bg-red-100 text-red-700",
};

function formatTime(iso) {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "medium" });
}

function downloadFile(content, filename, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

function LogRow({ event, expanded, onToggle }) {
  const hasDetails = Boolean(event.details && Object.keys(event.details).length);
  return (
    <li className="border-b border-neutral-100 last:border-b-0">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        className="flex w-full cursor-pointer items-start gap-3 px-3 py-2.5 text-left hover:bg-neutral-50"
      >
        <span className="mt-0.5 shrink-0 font-mono text-[11px] text-neutral-400">{formatTime(event.time)}</span>
        <span
          className={cn(
            "mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase",
            LEVEL_STYLES[event.level] || LEVEL_STYLES.info
          )}
        >
          {LEVEL_LABELS[event.level] ? event.level : "info"}
        </span>
        <span className="mt-0.5 shrink-0 rounded-full bg-neutral-900/5 px-2 py-0.5 text-[10px] font-medium text-neutral-600">
          {CATEGORY_LABELS[event.category] || event.category}
        </span>
        <span className="min-w-0 flex-1 break-words text-xs text-neutral-800">{event.message}</span>
        {hasDetails ? (
          <ChevronDown className={cn("mt-0.5 size-3.5 shrink-0 text-neutral-400 transition-transform", expanded && "rotate-180")} />
        ) : null}
      </button>
      {expanded && hasDetails ? (
        <pre className="mx-3 mb-3 overflow-x-auto rounded-xl bg-neutral-50 p-3 text-[11px] leading-relaxed text-neutral-700">
          {JSON.stringify(event.details, null, 2)}
        </pre>
      ) : null}
    </li>
  );
}

export function LogsPanel() {
  useLanguage();
  const [version, setVersion] = useState(0);
  const [enabled, setEnabled] = useState(() => isLogEnabled());
  const [level, setLevel] = useState("all");
  const [category, setCategory] = useState("all");
  const [query, setQuery] = useState("");
  const [expandedId, setExpandedId] = useState(null);
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => subscribeLogs(() => setVersion((v) => v + 1)), []);

  const allEvents = useMemo(() => getLogEvents(), [version]);
  const visible = useMemo(
    () => filterLogEvents(allEvents, { level, category, query }),
    [allEvents, level, category, query]
  );

  const toggleEnabled = () => {
    const next = !enabled;
    setLogEnabled(next);
    setEnabled(next);
  };

  const copyVisible = async () => {
    try {
      await navigator.clipboard.writeText(formatLogsAsText(visible));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* browser has no permission for the clipboard */
    }
  };

  const clearAll = () => {
    if (!confirmingClear) {
      setConfirmingClear(true);
      return;
    }
    clearLogEvents();
    setExpandedId(null);
    setConfirmingClear(false);
  };

  const selectClass =
    "rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs text-neutral-800 outline-none focus:border-neutral-400 focus:bg-white";
  const buttonClass =
    "inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-neutral-200 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-40";

  return (
    <div className="space-y-4">
      <div className="border-b border-neutral-100 pb-4">
        <h2 className="text-xl font-semibold tracking-tight text-neutral-900">{t("logs.title")}</h2>
        <p className="mt-1 text-xs text-neutral-500">
          Chamadas de modelo, tentativas e fallbacks, anexos e ações do Canvas, para diagnóstico. Os logs ficam só neste
          navegador (até {LOG_LIMIT} eventos) e nunca guardam chaves de API, cabeçalhos de autorização nem o texto das
          conversas: anexos aparecem só com nome, tipo e tamanho.
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-neutral-200/90 bg-neutral-50/50 p-4">
        <div>
          <div className="text-sm font-medium text-neutral-900">{t("logs.recordEvents")}</div>
          <p className="mt-0.5 text-xs text-neutral-500">
            {enabled ? "Ligado: novos eventos são guardados neste navegador." : "Desligado: nada novo é guardado."}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          onClick={toggleEnabled}
          className={cn(
            "relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors",
            enabled ? "bg-neutral-900" : "bg-neutral-300"
          )}
        >
          <span
            className={cn(
              "inline-block size-5 rounded-full bg-white shadow transition-transform",
              enabled ? "translate-x-5" : "translate-x-0.5"
            )}
          />
          <span className="sr-only">{t("logs.recordEvents")}</span>
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-[12rem] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-neutral-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar em mensagens e detalhes"
            className="w-full rounded-xl border border-neutral-200 bg-neutral-50 py-2 pl-9 pr-3 text-xs text-neutral-800 placeholder-neutral-400 outline-none focus:border-neutral-400 focus:bg-white"
          />
        </label>
        <select aria-label="Filtrar por nível" value={level} onChange={(e) => setLevel(e.target.value)} className={selectClass}>
          {Object.entries(LEVEL_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <select aria-label="Filtrar por função" value={category} onChange={(e) => setCategory(e.target.value)} className={selectClass}>
          <option value="all">{CATEGORY_LABELS.all}</option>
          {LOG_CATEGORIES.map((value) => (
            <option key={value} value={value}>
              {CATEGORY_LABELS[value]}
            </option>
          ))}
        </select>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-neutral-500">
          {visible.length} de {allEvents.length} evento(s) mostrados
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={copyVisible} disabled={!visible.length} className={buttonClass}>
            <Copy className="size-3.5" />
            {copied ? "Copiado" : "Copiar"}
          </button>
          <button
            type="button"
            disabled={!visible.length}
            onClick={() => downloadFile(formatLogsAsJson(visible), logFileName("json"), "application/json")}
            className={buttonClass}
          >
            <Download className="size-3.5" />
            Baixar .json
          </button>
          <button
            type="button"
            disabled={!visible.length}
            onClick={() => downloadFile(formatLogsAsText(visible), logFileName("txt"), "text/plain;charset=utf-8")}
            className={buttonClass}
          >
            <Download className="size-3.5" />
            Baixar .txt
          </button>
          <button
            type="button"
            disabled={!allEvents.length}
            onClick={clearAll}
            onBlur={() => setConfirmingClear(false)}
            className={cn(
              buttonClass,
              confirmingClear ? "border-red-300 bg-red-50 text-red-700 hover:bg-red-100" : "hover:text-red-700"
            )}
          >
            <Trash2 className="size-3.5" />
            {confirmingClear ? "Confirmar limpeza" : "Limpar"}
          </button>
        </div>
      </div>

      <div className="rounded-2xl border border-neutral-200/90 bg-white">
        {visible.length ? (
          <ul role="log" aria-live="polite" className="max-h-[60vh] overflow-y-auto">
            {visible.map((event) => (
              <LogRow
                key={event.id}
                event={event}
                expanded={expandedId === event.id}
                onToggle={() => setExpandedId(expandedId === event.id ? null : event.id)}
              />
            ))}
          </ul>
        ) : (
          <p className="px-4 py-10 text-center text-xs text-neutral-500">
            {allEvents.length
              ? "Nenhum evento com esses filtros."
              : enabled
                ? "Nenhum evento ainda. Use o app e os registros aparecem aqui."
                : "O registro está desligado. Ligue acima para guardar novos eventos."}
          </p>
        )}
      </div>
    </div>
  );
}
