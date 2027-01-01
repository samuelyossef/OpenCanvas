import React, { useCallback, useEffect, useRef, useState } from "react";
import { Check, KeyRound, Loader2, RotateCw, Search } from "lucide-react";
import { t } from "../i18n";
import { useLanguage } from "../i18n/useLanguage.js";
import { getComposioApiKey, setComposioApiKey } from "../config/apiKey";
import { authorizeComposioToolkit, isComposioAuthConfigId, listComposioToolkits } from "../services/composio";
import { getComposioAuthConfigId, setComposioAuthConfigId } from "../config/composioAuthConfigs";
import { cn } from "../lib/utils";
import { getAppsChatEnabled, setAppsChatEnabled } from "../config/composioPrefs";
import { readComposioReturn, stripComposioReturn } from "../lib/composioReturn";

const SEARCH_DELAY_MS = 300;
const SECONDARY =
  "cursor-pointer rounded-full border border-neutral-200 px-3.5 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-100 disabled:cursor-default disabled:opacity-50";

function AppLogo({ app }) {
  const [failed, setFailed] = useState(false);
  if (app.logo && !failed) {
    return (
      <img
        src={app.logo}
        alt=""
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="size-6 object-contain"
      />
    );
  }
  return <span className="text-sm font-semibold text-neutral-500">{(app.name || app.slug).charAt(0).toUpperCase()}</span>;
}

function AppCard({ app, busy, onConnect }) {
  return (
    <li className="flex items-center gap-3 rounded-2xl border border-neutral-200/90 bg-white p-3 transition-colors hover:border-neutral-300">
      <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-neutral-200 bg-neutral-50">
        <AppLogo app={app} />
      </span>
      <span className="min-w-0 flex-1 truncate text-sm font-medium text-neutral-900" title={app.name || app.slug}>
        {app.name || app.slug}
      </span>
      {app.connected ? (
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-800">
          <Check className="size-3" />
          {app.isNoAuth ? t("composio.ready") : t("composio.connected")}
        </span>
      ) : (
        <button type="button" onClick={() => onConnect(app)} disabled={busy} className={cn("shrink-0", SECONDARY)}>
          {busy ? <Loader2 className="size-3.5 animate-spin" aria-label={t("composio.loading")} /> : t("composio.connect")}
        </button>
      )}
    </li>
  );
}

/** Opt-in: lets the chat use the apps connected through Composio. Reads run alone; changes wait for confirmation. Off by default. */
function AppsChatSwitch() {
  const [enabled, setEnabled] = useState(getAppsChatEnabled());
  const toggle = (event) => {
    setAppsChatEnabled(event.target.checked);
    setEnabled(getAppsChatEnabled());
  };
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-neutral-200/90 bg-white p-3">
      <input type="checkbox" checked={enabled} onChange={toggle} className="mt-0.5 size-4 accent-neutral-900" />
      <span className="text-xs leading-relaxed text-neutral-600">
        <span className="block text-sm font-medium text-neutral-900">{t("composio.appsChat")}</span>
        {t("composio.appsChatDesc")}
      </span>
    </label>
  );
}

/** The catalog of apps: search, "connected" filter and pages of results. */
function AppCatalog({ onStatus }) {
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [connectedOnly, setConnectedOnly] = useState(false);
  const [page, setPage] = useState({ items: [], cursor: null });
  const [loading, setLoading] = useState(true);
  const [busySlug, setBusySlug] = useState("");
  const [needsConfig, setNeedsConfig] = useState(null);
  const [configInput, setConfigInput] = useState("");
  const [version, setVersion] = useState(0);
  const request = useRef(0);
  const waitingForAuth = useRef(false);
  // Set when the page was opened by the return from an app's authorization; read once, then removed from the URL.
  const [returnedApp] = useState(() => readComposioReturn(window.location.href));

  useEffect(() => {
    if (!returnedApp) return;
    window.history.replaceState(window.history.state, "", stripComposioReturn(window.location.href));
  }, [returnedApp]);

  useEffect(() => {
    const timer = setTimeout(() => setSearch(query.trim()), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [query]);

  // Only the newest request may write the list: an older, slower search must not replace it.
  const fetchPage = useCallback(
    async (cursor) => {
      const id = ++request.current;
      setLoading(true);
      try {
        const next = await listComposioToolkits({ search, connectedOnly, cursor });
        if (id !== request.current) return;
        setPage((prev) => ({ items: cursor ? [...prev.items, ...next.items] : next.items, cursor: next.cursor }));
        onStatus({ tone: "", text: "" });
      } catch (error) {
        if (id !== request.current) return;
        if (!cursor) setPage({ items: [], cursor: null });
        onStatus({ tone: "error", text: error?.message || t("composio.err.generic") });
      } finally {
        if (id === request.current) setLoading(false);
      }
    },
    [search, connectedOnly, onStatus],
  );

  useEffect(() => {
    fetchPage();
  }, [fetchPage, version]);

  // Back from the authorization tab: reload so the app shows as connected.
  useEffect(() => {
    const onFocus = () => {
      if (!waitingForAuth.current) return;
      waitingForAuth.current = false;
      setVersion((v) => v + 1);
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, []);

  const connect = async (app) => {
    setBusySlug(app.slug);
    try {
      const url = await authorizeComposioToolkit(app.slug, { authConfigId: getComposioAuthConfigId(app.slug) });
      if (!url) throw new Error(t("composio.err.generic"));
      waitingForAuth.current = true;
      const opened = window.open(url, "_blank");
      if (opened) opened.opener = null;
      onStatus(
        opened
          ? { tone: "ok", text: t("composio.opened", { app: app.name || app.slug }) }
          : { tone: "error", text: t("composio.popupBlocked", { url }) },
      );
    } catch (error) {
      onStatus({ tone: "error", text: error?.message || t("composio.err.generic") });
      // Composio has no login for this app: ask for the person's own auth config id.
      if (error?.noManagedAuth) {
        setNeedsConfig({ slug: app.slug, name: app.name || app.slug });
        setConfigInput("");
      }
    } finally {
      setBusySlug("");
    }
  };

  const saveAuthConfig = () => {
    const id = configInput.trim();
    if (!needsConfig) return;
    if (!isComposioAuthConfigId(id) || !setComposioAuthConfigId(needsConfig.slug, id)) {
      onStatus({ tone: "error", text: t("composio.authConfig.invalid") });
      return;
    }
    const app = needsConfig;
    setNeedsConfig(null);
    connect(app);
  };

  const tab = (value, label) => (
    <button
      type="button"
      aria-pressed={connectedOnly === value}
      onClick={() => setConnectedOnly(value)}
      className={cn(
        "cursor-pointer rounded-full px-3 py-1.5 text-xs font-medium transition-colors",
        connectedOnly === value ? "bg-neutral-900 text-white" : "text-neutral-600 hover:bg-neutral-100",
      )}
    >
      {label}
    </button>
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <label className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-3.5 -translate-y-1/2 text-neutral-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("composio.search")}
            aria-label={t("composio.search")}
            className="w-full rounded-full border border-neutral-200 py-2 pr-3 pl-9 text-sm outline-none focus:border-neutral-400"
          />
        </label>
        <div className="flex items-center gap-1">
          {tab(false, t("composio.all"))}
          {tab(true, t("composio.connectedTab"))}
          <button
            type="button"
            onClick={() => setVersion((v) => v + 1)}
            disabled={loading}
            aria-label={t("composio.refresh")}
            title={t("composio.refresh")}
            className="cursor-pointer rounded-full p-2 text-neutral-500 hover:bg-neutral-100 disabled:cursor-default"
          >
            <RotateCw className={cn("size-3.5", loading && "animate-spin")} />
          </button>
        </div>
      </div>

      {returnedApp && (
        <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs leading-relaxed text-emerald-900">
          {t("composio.returned", { app: returnedApp })}
        </p>
      )}

      {needsConfig && (
        <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3">
          <p className="text-sm font-medium text-neutral-800">{t("composio.authConfig.title")}</p>
          <p className="text-xs text-neutral-600">{t("composio.authConfig.help", { app: needsConfig.name })}</p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              value={configInput}
              onChange={(e) => setConfigInput(e.target.value)}
              placeholder={t("composio.authConfig.placeholder")}
              aria-label={t("composio.authConfig.placeholder")}
              className="flex-1 rounded-full border border-neutral-200 bg-white px-3.5 py-1.5 text-sm outline-none focus:border-neutral-400"
            />
            <div className="flex gap-2">
              <button type="button" onClick={saveAuthConfig} className={SECONDARY}>
                {t("composio.authConfig.save")}
              </button>
              <button type="button" onClick={() => setNeedsConfig(null)} className={SECONDARY}>
                {t("composio.cancel")}
              </button>
            </div>
          </div>
        </div>
      )}

      {page.items.length > 0 && (
        <ul className="grid gap-2 sm:grid-cols-2" aria-busy={loading}>
          {page.items.map((app) => (
            <AppCard key={app.slug} app={app} busy={busySlug === app.slug} onConnect={connect} />
          ))}
        </ul>
      )}

      {loading && page.items.length === 0 && (
        <ul className="grid gap-2 sm:grid-cols-2" aria-label={t("composio.loading")}>
          {Array.from({ length: 6 }, (_, i) => (
            <li key={i} className="h-16 animate-pulse rounded-2xl bg-neutral-100" />
          ))}
        </ul>
      )}

      {!loading && page.items.length === 0 && (
        <p className="rounded-2xl border border-dashed border-neutral-200 p-6 text-center text-xs text-neutral-500">
          {connectedOnly && !search ? t("composio.emptyConnected") : t("composio.empty")}
        </p>
      )}

      {page.cursor && (
        <div className="flex justify-center">
          <button type="button" onClick={() => fetchPage(page.cursor)} disabled={loading} className={SECONDARY}>
            {loading ? t("composio.loading") : t("composio.loadMore")}
          </button>
        </div>
      )}
    </div>
  );
}

/** Settings page: the person's own Composio key and the apps connected through it. */
export function ComposioPanel() {
  useLanguage();
  const [savedKey, setSavedKey] = useState(getComposioApiKey());
  const [key, setKey] = useState("");
  const [editing, setEditing] = useState(false);
  const [status, setStatus] = useState({ tone: "", text: "" });
  const showForm = !savedKey || editing;

  const store = (value) => {
    setComposioApiKey(value);
    setSavedKey(getComposioApiKey());
    setKey("");
    setEditing(false);
    setStatus({ tone: "ok", text: value.trim() ? t("composio.saved") : t("composio.removed") });
  };

  const save = (event) => {
    event.preventDefault();
    if (key.trim()) store(key);
  };

  return (
    <div className="space-y-5">
      <div className="border-b border-neutral-100 pb-4">
        <h2 className="text-xl font-semibold tracking-tight text-neutral-900">{t("composio.title")}</h2>
        <p className="mt-1 max-w-2xl text-xs leading-relaxed text-neutral-500">{t("composio.desc")}</p>
      </div>

      {showForm ? (
        <form onSubmit={save} className="flex flex-col gap-2 sm:flex-row">
          <input
            type="password"
            autoComplete="off"
            spellCheck={false}
            value={key}
            onChange={(e) => setKey(e.target.value)}
            placeholder={t("composio.keyPlaceholder")}
            aria-label={t("composio.keyLabel")}
            className="flex-1 rounded-full border border-neutral-200 px-4 py-2 text-sm outline-none focus:border-neutral-400"
          />
          <div className="flex gap-2">
            {editing && (
              <button type="button" onClick={() => setEditing(false)} className={SECONDARY}>
                {t("composio.cancel")}
              </button>
            )}
            <button
              type="submit"
              disabled={!key.trim()}
              className="cursor-pointer rounded-full bg-neutral-900 px-4 py-2 text-xs font-medium text-white hover:opacity-90 disabled:cursor-default disabled:opacity-40"
            >
              {t("composio.save")}
            </button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-neutral-200/90 bg-neutral-50/60 px-4 py-2.5">
          <span className="flex items-center gap-2 text-xs font-medium text-neutral-700">
            <KeyRound className="size-3.5" />
            {t("composio.keySaved")}
          </span>
          <span className="flex gap-2">
            <button type="button" onClick={() => setEditing(true)} className={SECONDARY}>
              {t("composio.changeKey")}
            </button>
            <button type="button" onClick={() => store("")} className={SECONDARY}>
              {t("composio.remove")}
            </button>
          </span>
        </div>
      )}

      {status.text && (
        <p role="status" className={cn("text-xs break-words", status.tone === "error" ? "text-red-700" : "text-emerald-700")}>
          {status.text}
        </p>
      )}

      {savedKey ? (
        // A new key is another Composio project: start the catalog over.
        <>
          <AppsChatSwitch />
          <AppCatalog key={savedKey} onStatus={setStatus} />
        </>
      ) : (
        <p className="rounded-2xl border border-dashed border-neutral-200 p-6 text-center text-xs text-neutral-500">
          {t("composio.noKey")}
        </p>
      )}
    </div>
  );
}
